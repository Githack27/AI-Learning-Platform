import { eq, and, inArray, sql } from 'drizzle-orm'
import * as k from '../db/knowledge-schema.js'
import * as t from '../db/schema.js'
import { documentAccess, academicYear } from '../knowledge/routes.js'
import { semanticIds, reciprocalRankFuse } from '../knowledge/semantic.js'
import { ensureCurriculumMaterials } from '../knowledge/materials.js'
import {
  ensureTextbookCatalog,
  textbookSources,
} from '../knowledge/textbooks.js'
import { summarizeDocument } from './summaries.js'
import { hash } from './cache.js'

const stopWords = new Set(
  'the and for with this that what how why are can you explain please from about title chapter textbook book current called name'.split(
    ' ',
  ),
)
const normalizedQuery = (query) =>
  query.toLowerCase().replace(/\b(?:maths|math)\b/g, 'mathematics')
const followupWords = new Set(
  'a an the it its this that these those same explain explanation tell me more again example examples give please can could would you i don t understand in detail simple simpler terms continue yes show how why what is are was were do does did mean meaning name title to solve solution about elaborate further'.split(
    ' ',
  ),
)
export function followupSourceIds(message, history) {
  const words = message.toLowerCase().match(/[\p{L}\p{M}\p{N}]+/gu) || []
  if (!words.length || words.some((word) => !followupWords.has(word))) return []
  return [
    ...new Set(
      (history.at(-1)?.citations || []).map((citation) => citation.documentId),
    ),
  ]
    .filter((id) => typeof id === 'string' && /^[\da-f-]{36}$/i.test(id))
    .slice(0, 3)
}

export async function retrieveContext(
  db,
  profileId,
  userId,
  query,
  {
    cache,
    includePrivate = false,
    previousDocumentIds = [],
    viewCriteria,
  } = {},
) {
  const [school] = profileId
    ? await db
        .select({
          boardCode: t.educationBoards.code,
          grade: t.schoolClasses.code,
          language: t.languages.name,
          start: t.schoolDetails.academic_start_year,
          end: t.schoolDetails.academic_end_year,
        })
        .from(t.schoolDetails)
        .innerJoin(
          t.educationBoards,
          eq(t.educationBoards.id, t.schoolDetails.education_board_id),
        )
        .innerJoin(
          t.schoolClasses,
          eq(t.schoolClasses.id, t.schoolDetails.school_class_id),
        )
        .leftJoin(
          t.userPreferences,
          eq(
            t.userPreferences.learner_profile_id,
            t.schoolDetails.learner_profile_id,
          ),
        )
        .leftJoin(
          t.languages,
          eq(t.languages.id, t.userPreferences.preferred_language_id),
        )
        .where(eq(t.schoolDetails.learner_profile_id, profileId))
    : []
  const scope = viewCriteria
    ? {
        boardCode: viewCriteria.boardCode,
        grade: viewCriteria.grade,
        academicYear: viewCriteria.academicYear,
        language: viewCriteria.language,
      }
    : school
      ? {
          boardCode: school.boardCode,
          grade: school.grade.replace('CLASS_', ''),
          academicYear:
            school.start && school.end === school.start + 1
              ? `${school.start}-${String(school.end % 100).padStart(2, '0')}`
              : academicYear(),
          language: school.language || 'English',
        }
      : null
  let resources = [],
    files = []
  if (scope) {
    if ((await textbookSources(db, scope)).length)
      await ensureTextbookCatalog(db, scope, userId)
    resources = await ensureCurriculumMaterials(db, scope, userId)
    if (resources.length)
      files = await db
        .select()
        .from(k.resourceFiles)
        .where(
          inArray(
            k.resourceFiles.resource_id,
            resources.map((resource) => resource.id),
          ),
        )
        .orderBy(k.resourceFiles.resource_id, k.resourceFiles.position)
  }
  const queryText = normalizedQuery(
    [viewCriteria?.subject, query].filter(Boolean).join(' '),
  )
  const terms = [...new Set(queryText.match(/[\p{L}\p{M}\p{N}]+/gu) || [])]
    .filter((word) => word.length > 2 && !stopWords.has(word))
    .slice(0, 20)
  const subjectResources = resources.filter((resource) =>
    terms.some((term) =>
      normalizedQuery(resource.subject || resource.title).includes(term),
    ),
  )
  const subjectIds = new Set(subjectResources.map((resource) => resource.id))
  const relevantFiles = subjectIds.size
    ? files.filter((file) => subjectIds.has(file.resource_id))
    : files
  const readyIds = files
    .filter((file) => file.status === 'READY')
    .map((file) => file.document_id)
    .filter(Boolean)
  const relevantIds = relevantFiles
    .map((file) => file.document_id)
    .filter(Boolean)
  const visibility = includePrivate
    ? documentAccess(profileId)
    : and(
        eq(k.sourceDocuments.visibility, 'GLOBAL'),
        eq(k.sourceDocuments.status, 'APPROVED'),
      )
  const access = and(
    visibility,
    previousDocumentIds.length
      ? inArray(k.sourceDocuments.id, previousDocumentIds)
      : undefined,
    scope
      ? sql`(
    ${k.sourceDocuments.visibility} <> 'GLOBAL' OR
    (${readyIds.length ? inArray(k.sourceDocuments.id, readyIds) : sql`FALSE`}) OR
    (coalesce(${k.sourceDocuments.classification}->>'provenance','') <> 'VERIFIED_PUBLISHER_REFERENCE'
     AND NOT EXISTS (SELECT 1 FROM resource_files rf WHERE rf.document_id=${k.sourceDocuments.id}) AND
      (NOT EXISTS (SELECT 1 FROM learning_resources lr WHERE lr.source_document_id=${k.sourceDocuments.id}) OR
       EXISTS (SELECT 1 FROM learning_resources lr WHERE lr.source_document_id=${k.sourceDocuments.id}
        AND lr.board_code=${scope.boardCode} AND lr.grade IN (${scope.grade},'ANY')
        AND lr.academic_year IN (${scope.academicYear},'ANY')
        AND lower(lr.language_code) IN (${scope.language.toLowerCase()},'any'))))
  )`
      : undefined,
    subjectIds.size
      ? sql`(${k.sourceDocuments.visibility} <> 'GLOBAL' OR ${relevantIds.length ? inArray(k.sourceDocuments.id, relevantIds) : sql`FALSE`})`
      : undefined,
  )
  const projection = {
    id: k.knowledgeChunks.id,
    text: k.knowledgeChunks.chunk_content,
    page: k.knowledgeChunks.page_number,
    documentId: k.sourceDocuments.id,
    title: k.sourceDocuments.title,
    url: k.sourceDocuments.source_url,
  }
  const revision = hash(
    relevantFiles.map((file) => [file.id, file.status, file.document_id]),
  )
  const key = `retrieval:v2:${userId}:${includePrivate}:${hash(scope || {})}:${hash(previousDocumentIds)}:${revision}:${hash(queryText.trim())}`
  let ids = await cache?.get(key)
  if (!ids) {
    const search = terms.map((term) => `'${term}'`).join(' | ') || "'__empty__'"
    const keyword = await db
      .select(projection)
      .from(k.knowledgeChunks)
      .innerJoin(
        k.sourceDocuments,
        eq(k.sourceDocuments.id, k.knowledgeChunks.document_id),
      )
      .where(
        and(
          access,
          sql`${k.knowledgeChunks.search_vector} @@ to_tsquery('simple',${search})`,
        ),
      )
      .orderBy(
        sql`ts_rank(${k.knowledgeChunks.search_vector},to_tsquery('simple',${search})) DESC`,
      )
      .limit(24)
    let semantic = []
    try {
      const eligible = await db
        .select({ id: k.sourceDocuments.id })
        .from(k.sourceDocuments)
        .where(access)
        .limit(2000)
      const found = eligible.length
        ? await semanticIds(queryText, {
            documentIds: eligible.map((row) => row.id),
          })
        : []
      if (found.length) {
        const allowed = await db
          .select(projection)
          .from(k.knowledgeChunks)
          .innerJoin(
            k.sourceDocuments,
            eq(k.sourceDocuments.id, k.knowledgeChunks.document_id),
          )
          .where(and(access, inArray(k.knowledgeChunks.id, found)))
        semantic = found
          .map((id) => allowed.find((row) => row.id === id))
          .filter(Boolean)
      }
    } catch {
      /* Keyword and chapter evidence remain available during vector recovery. */
    }
    // Read the real opening page, not a chapter-number occurrence elsewhere.
    const chapter = queryText.match(/\bchapter\s*(\d+)\b/)
    const exact = previousDocumentIds.length
      ? previousDocumentIds.map((document_id) => ({ document_id }))
      : chapter && subjectIds.size
        ? relevantFiles.filter(
            (file) =>
              file.document_id &&
              new RegExp(`\\bChapter ${Number(chapter[1])}:`, 'i').test(
                file.title,
              ),
          )
        : []
    const anchors = exact.length
      ? await db
          .select(projection)
          .from(k.knowledgeChunks)
          .innerJoin(
            k.sourceDocuments,
            eq(k.sourceDocuments.id, k.knowledgeChunks.document_id),
          )
          .where(
            and(
              access,
              inArray(
                k.sourceDocuments.id,
                exact.map((file) => file.document_id),
              ),
              eq(k.knowledgeChunks.chunk_index, 0),
            ),
          )
          .orderBy(sql`length(${k.sourceDocuments.title})`)
          .limit(3)
      : []
    ids = [
      ...new Set(
        (anchors.length && /\b(title|name|called)\b/.test(queryText)
          ? anchors.slice(0, 2)
          : [...anchors, ...reciprocalRankFuse(keyword, semantic, 6)]
        ).map((row) => row.id),
      ),
    ].slice(0, 6)
    await cache?.put(key, ids, 120)
  }
  // Recheck database ACLs even when the Redis ID cache hits.
  const rows = ids.length
    ? await db
        .select(projection)
        .from(k.knowledgeChunks)
        .innerJoin(
          k.sourceDocuments,
          eq(k.sourceDocuments.id, k.knowledgeChunks.document_id),
        )
        .where(and(access, inArray(k.knowledgeChunks.id, ids)))
    : []
  const passages = ids
    .map((id) => rows.find((row) => row.id === id))
    .filter(Boolean)
  const overviews = []
  if (resources.length)
    overviews.push({
      title: 'Learner curriculum library',
      method: 'catalogue status, not evidence',
      text: (subjectResources.length ? subjectResources : resources)
        .map((resource) => {
          const parts = files.filter((file) => file.resource_id === resource.id)
          return `${resource.title}: ${parts.filter((file) => file.status === 'READY').length}/${parts.length} PDFs ready for retrieval`
        })
        .join('\n')
        .slice(0, 3000),
    })
  const docIds = [...new Set(passages.map((row) => row.documentId))].slice(0, 3)
  for (const id of docIds) {
    const [digest] = await db
      .select()
      .from(k.documentDigests)
      .where(eq(k.documentDigests.document_id, id))
    if (digest) {
      overviews.push({
        documentId: id,
        title: passages.find((row) => row.documentId === id).title,
        text: digest.overview.slice(0, 2200),
        method: 'shared extractive concept map',
      })
    } else {
      const [document] = await db
        .select()
        .from(k.sourceDocuments)
        .where(and(access, eq(k.sourceDocuments.id, id)))
      if (document) {
        const summary = await summarizeDocument(db, document, userId, {
          generate: false,
        })
        overviews.push({
          documentId: id,
          title: document.title,
          text: summary.overview.slice(0, 2200),
          method: summary.method,
        })
      }
    }
  }
  return { passages, overviews }
}
