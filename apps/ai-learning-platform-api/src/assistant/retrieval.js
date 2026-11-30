import { eq, and, inArray, sql } from 'drizzle-orm'
import * as k from '../db/knowledge-schema.js'
import { documentAccess } from '../knowledge/routes.js'
import { semanticIds, reciprocalRankFuse } from '../knowledge/semantic.js'
import { summarizeDocument } from './summaries.js'
import { hash } from './cache.js'
import * as t from '../db/schema.js'
const stopWords = new Set([
  'the',
  'and',
  'for',
  'with',
  'this',
  'that',
  'what',
  'how',
  'why',
  'are',
  'can',
  'you',
  'explain',
  'please',
  'from',
  'about',
])
export async function retrieveContext(
  db,
  profileId,
  userId,
  query,
  { cache, includePrivate = false } = {},
) {
  const [school] = profileId
    ? await db
        .select({
          boardCode: t.educationBoards.code,
          grade: t.schoolClasses.code,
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
        .where(eq(t.schoolDetails.learner_profile_id, profileId))
    : []
  const visibility = includePrivate
    ? documentAccess(profileId)
    : and(
        eq(k.sourceDocuments.visibility, 'GLOBAL'),
        eq(k.sourceDocuments.status, 'APPROVED'),
      )
  const access = and(
    visibility,
    school
      ? sql`(${k.sourceDocuments.visibility} <> 'GLOBAL' OR NOT EXISTS (SELECT 1 FROM learning_resources lr WHERE lr.source_document_id=${k.sourceDocuments.id}) OR EXISTS (SELECT 1 FROM learning_resources lr WHERE lr.source_document_id=${k.sourceDocuments.id} AND lr.board_code=${school.boardCode} AND lr.grade IN (${school.grade.replace('CLASS_', '')},'ANY')))`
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
  const key = `retrieval:${userId}:${includePrivate}:${school?.boardCode || ''}:${school?.grade || ''}:${hash(query.toLowerCase().trim())}`
  let ids = await cache?.get(key)
  if (!ids) {
    const terms = (query.toLowerCase().match(/[\p{L}\p{M}\p{N}]+/gu) || [])
      .filter((word) => word.length > 2 && !stopWords.has(word))
      .slice(0, 20)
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
      .limit(20)
    let semantic = []
    try {
      const found = await semanticIds(query)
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
    } catch {}
    ids = reciprocalRankFuse(keyword, semantic, 6).map((row) => row.id)
    await cache?.put(key, ids, 60)
  }
  if (!ids.length) return { passages: [], overviews: [] }
  // Recheck ACLs on every cache hit; sharing revocation immediately removes access.
  const rows = await db
    .select(projection)
    .from(k.knowledgeChunks)
    .innerJoin(
      k.sourceDocuments,
      eq(k.sourceDocuments.id, k.knowledgeChunks.document_id),
    )
    .where(and(access, inArray(k.knowledgeChunks.id, ids)))
  const passages = ids
    .map((id) => rows.find((row) => row.id === id))
    .filter(Boolean)
  const docIds = [...new Set(passages.map((row) => row.documentId))].slice(0, 3)
  if (!docIds.length) return { passages: [], overviews: [] }
  const documents = await db
    .select()
    .from(k.sourceDocuments)
    .where(and(access, inArray(k.sourceDocuments.id, docIds)))
  const overviews = []
  for (const document of documents) {
    const summary = await summarizeDocument(db, document, userId, {
      generate: false,
    })
    overviews.push({
      documentId: document.id,
      title: document.title,
      text: summary.overview.slice(0, 3000),
      method: summary.method,
    })
  }
  return { passages, overviews }
}
