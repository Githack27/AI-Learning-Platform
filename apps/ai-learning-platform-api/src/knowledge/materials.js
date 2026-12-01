import { and, eq, inArray, sql } from 'drizzle-orm'
import { createHash } from 'node:crypto'
import * as k from '../db/knowledge-schema.js'
import { matchesHost, normalizeUrl, validateDocumentBytes } from './safety.js'
import { openPublisherPdf } from './publisher-files.js'
import {
  storeOriginal,
  openOriginalPdf,
  readOriginal,
  recentReferenceOriginal,
} from './storage.js'
import { extractDocument, chunkSections } from './processing.js'

// Only reviewed, public publisher references enter this automatic pipeline.
// Search results and private uploads retain their separate review/ACL workflow.
export function referenceFiles(resource) {
  if (
    resource.status !== 'APPROVED' ||
    resource.visibility !== 'GLOBAL' ||
    resource.is_portal
  )
    return []
  if (resource.metadata?.resolver && resource.metadata.chapters?.length)
    return resource.metadata.chapters.slice(0, 500).map((chapter, index) => ({
      position: index + 1,
      title: chapter.title || `PDF ${index + 1}`,
      source_url: normalizeUrl(chapter.url),
    }))
  return /\.pdf(?:$|\?)/i.test(resource.external_url || '')
    ? [
        {
          position: 1,
          title: resource.title,
          source_url: normalizeUrl(resource.external_url),
        },
      ]
    : []
}

export async function ensureResourceFiles(db, resource, userId) {
  const references = referenceFiles(resource)
  if (!references.length) return []
  const saved = await db
    .select()
    .from(k.resourceFiles)
    .where(eq(k.resourceFiles.resource_id, resource.id))
    .orderBy(k.resourceFiles.position)
  if (
    saved.length === references.length &&
    references.every(
      (reference, index) =>
        saved[index]?.source_url === reference.source_url &&
        !(
          saved[index].status === 'FAILED' &&
          Date.now() - new Date(saved[index].updated_at).getTime() > 3600000
        ),
    )
  )
    return saved
  return db.transaction(async (tx) => {
    await tx.execute(
      sql`select pg_advisory_xact_lock(hashtext(${resource.id}))`,
    )
    for (const reference of references) {
      const [file] = await tx
        .insert(k.resourceFiles)
        .values({ resource_id: resource.id, ...reference })
        .onConflictDoNothing()
        .returning()
      if (file) {
        const [job] = await tx
          .insert(k.ingestionJobs)
          .values({
            kind: 'MATERIAL',
            criteria: { fileId: file.id },
            requested_by: userId,
          })
          .returning()
        await tx
          .update(k.resourceFiles)
          .set({ job_id: job.id })
          .where(eq(k.resourceFiles.id, file.id))
      }
    }
    for (const file of saved.filter(
      (file) =>
        file.status === 'FAILED' &&
        Date.now() - new Date(file.updated_at).getTime() > 3600000,
    )) {
      const [current] = await tx
        .select()
        .from(k.resourceFiles)
        .where(eq(k.resourceFiles.id, file.id))
      if (current.status !== 'FAILED') continue
      const [job] = await tx
        .insert(k.ingestionJobs)
        .values({
          kind: 'MATERIAL',
          criteria: { fileId: file.id },
          requested_by: userId,
        })
        .returning()
      await tx
        .update(k.resourceFiles)
        .set({
          job_id: job.id,
          status: 'PENDING',
          error_message: null,
          updated_at: new Date(),
        })
        .where(eq(k.resourceFiles.id, file.id))
    }
    return tx
      .select()
      .from(k.resourceFiles)
      .where(eq(k.resourceFiles.resource_id, resource.id))
      .orderBy(k.resourceFiles.position)
  })
}

export async function curriculumResources(db, criteria) {
  return db
    .select()
    .from(k.learningResources)
    .where(
      and(
        eq(k.learningResources.status, 'APPROVED'),
        eq(k.learningResources.visibility, 'GLOBAL'),
        eq(k.learningResources.is_portal, false),
        eq(k.learningResources.board_code, criteria.boardCode),
        inArray(k.learningResources.grade, [criteria.grade, 'ANY']),
        inArray(k.learningResources.academic_year, [
          criteria.academicYear,
          'ANY',
        ]),
        sql`lower(${k.learningResources.language_code}) IN (${criteria.language.toLowerCase()},'any')`,
      ),
    )
    .orderBy(k.learningResources.title)
    .limit(100)
}

export async function ensureCurriculumMaterials(db, criteria, userId) {
  const resources = await curriculumResources(db, criteria)
  for (const resource of resources)
    await ensureResourceFiles(db, resource, userId)
  return resources
}

export async function materialSource(db, fileId) {
  const [row] = await db
    .select({
      file: k.resourceFiles,
      resource: k.learningResources,
      source: k.knowledgeSources,
    })
    .from(k.resourceFiles)
    .innerJoin(
      k.learningResources,
      eq(k.learningResources.id, k.resourceFiles.resource_id),
    )
    .innerJoin(
      k.knowledgeSources,
      eq(k.knowledgeSources.id, k.learningResources.source_id),
    )
    .where(eq(k.resourceFiles.id, fileId))
  if (
    !row ||
    !row.source.is_active ||
    row.source.credibility_status !== 'VERIFIED' ||
    !referenceFiles(row.resource).some(
      (reference) => reference.source_url === row.file.source_url,
    ) ||
    !matchesHost(
      new URL(row.file.source_url).hostname,
      row.source.allowed_hosts,
    )
  )
    throw new Error('Source reference is no longer approved.')
  return row
}

export async function fetchReference(row, options = {}) {
  const file = await openPublisherPdf(row, options)
  const bytes = file.bytes || Buffer.allocUnsafe(file.size)
  if (!file.bytes) {
    let offset = 0
    for await (const part of file.body) {
      if (offset + part.length > bytes.length)
        throw new Error('Source returned an invalid PDF length.')
      part.copy(bytes, offset)
      offset += part.length
    }
    if (offset !== file.size)
      throw new Error('Source returned an incomplete PDF.')
  } else file.body?.destroy()
  validateDocumentBytes(bytes, 'application/pdf')
  if (!bytes.subarray(-2048).includes(Buffer.from('%%EOF')))
    throw new Error('Source returned an incomplete PDF.')
  return { bytes, mime: 'application/pdf', url: file.url }
}

function chapterHeading(sections) {
  const first = sections[0]?.text || ''
  const match = first
    .slice(0, 1600)
    .match(/\bChapter\s+(\d+)\s*\n\s*([^\n]{2,150})/i)
  if (!match || /^(?:\d|vIn|In these)/.test(match[2])) return null
  return `Chapter ${match[1]}: ${match[2].trim().replace(/\s+/g, ' ')}`
}

export function conceptDigest(sections) {
  // One shared, extractive concept map, with coverage of every extracted page.
  // No paid model calls and no claim that an extractive map is an abstractive summary.
  const headings = [],
    snippets = []
  for (const section of sections) {
    const lines = section.text
      .split('\n')
      .map((line) => line.trim())
      .filter(Boolean)
    for (const [index, line] of lines.entries())
      if (/^\d+(?:\.\d+){1,3}\s+[\p{L}]/u.test(line) && line.length < 160)
        headings.push({
          page: section.page,
          text: line.replace(/\s+/g, ' '),
          excerpt: lines
            .slice(index + 1, index + 5)
            .join(' ')
            .slice(0, 240),
        })
    snippets.push(
      `[PDF page ${section.page ?? '?'}] ${section.text.replace(/\s+/g, ' ').slice(0, 180)}`,
    )
  }
  const unique = [
    ...new Map(headings.map((heading) => [heading.text, heading])).values(),
  ].slice(0, 120)
  return {
    overview: [
      chapterHeading(sections),
      ...unique.map(
        (heading) =>
          `[PDF page ${heading.page}] ${heading.text}: ${heading.excerpt}`,
      ),
      ...snippets,
    ]
      .filter(Boolean)
      .join('\n')
      .slice(0, 14000),
    coverage: {
      method: 'extractive',
      pages: sections.length,
      concepts: unique,
      completeText:
        sections.reduce((sum, section) => sum + section.text.length, 0) <
        2000000,
    },
  }
}

export async function ingestMaterial(db, record, progress = async () => {}) {
  const row = await materialSource(db, record.criteria.fileId)
  await db
    .update(k.resourceFiles)
    .set({ status: 'PROCESSING', error_message: null, updated_at: new Date() })
    .where(eq(k.resourceFiles.id, row.file.id))
  let [document] = await db
    .select()
    .from(k.sourceDocuments)
    .where(
      and(
        eq(k.sourceDocuments.source_url, row.file.source_url),
        eq(k.sourceDocuments.visibility, 'GLOBAL'),
        eq(k.sourceDocuments.status, 'APPROVED'),
      ),
    )
    .orderBy(sql`${k.sourceDocuments.created_at} DESC`)
    .limit(1)
  if (!document) {
    await progress('DOWNLOADING')
    const cached = await recentReferenceOriginal(row.file.source_url)
    const acquired = cached
      ? { bytes: await readOriginal(cached.Key), mime: 'application/pdf' }
      : await fetchReference(row)
    validateDocumentBytes(acquired.bytes, 'application/pdf')
    const checksum = createHash('sha256').update(acquired.bytes).digest('hex')
    const key = `references/${createHash('sha256').update(row.file.source_url).digest('hex')}/${checksum}.pdf`
    if (cached && cached.Key !== key)
      throw new Error(
        'Source cached PDF checksum does not match its immutable key.',
      )
    try {
      if (!cached) await storeOriginal(key, acquired.bytes, 'application/pdf')
    } catch (error) {
      if (error.$metadata?.httpStatusCode !== 412) throw error
    }
    await progress('EXTRACTING')
    const extraction = await extractDocument(acquired.bytes, 'application/pdf')
    if (!extraction.sections.length || extraction.warnings?.length)
      throw new Error(
        'Source needs a text-accessible edition or manual extraction review.',
      )
    const heading = chapterHeading(extraction.sections)
    const title = heading
      ? `${row.resource.title} — ${heading}`
      : `${row.resource.title} — ${row.file.title}`
    const digest = conceptDigest(extraction.sections)
    const chunks = chunkSections(extraction.sections)
    if (!chunks.length) throw new Error('Source contains no readable passages.')
    await progress('SAVING_PASSAGES')
    document = await db.transaction(async (tx) => {
      await tx.execute(
        sql`select pg_advisory_xact_lock(hashtext(${row.file.source_url}))`,
      )
      const [existing] = await tx
        .select()
        .from(k.sourceDocuments)
        .where(
          and(
            eq(k.sourceDocuments.source_url, row.file.source_url),
            eq(k.sourceDocuments.checksum, checksum),
            eq(k.sourceDocuments.visibility, 'GLOBAL'),
            eq(k.sourceDocuments.status, 'APPROVED'),
          ),
        )
        .limit(1)
      if (existing) return existing
      const [saved] = await tx
        .insert(k.sourceDocuments)
        .values({
          source_id: row.source.id,
          title,
          document_type: row.resource.resource_type,
          source_url: row.file.source_url,
          storage_key: key,
          mime_type: 'application/pdf',
          checksum,
          version_label: checksum.slice(0, 12),
          visibility: 'GLOBAL',
          status: 'DRAFT',
          extraction,
          classification: {
            boardCode: row.resource.board_code,
            grade: row.resource.grade,
            academicYear: row.resource.academic_year,
            language: row.resource.language_code,
            subject: row.resource.subject,
            provenance: 'VERIFIED_PUBLISHER_REFERENCE',
          },
        })
        .returning()
      for (let offset = 0; offset < chunks.length; offset += 100)
        await tx.insert(k.knowledgeChunks).values(
          chunks.slice(offset, offset + 100).map((chunk) => ({
            ...chunk,
            document_id: saved.id,
          })),
        )
      await tx
        .insert(k.documentDigests)
        .values({ document_id: saved.id, checksum, ...digest })
      await tx
        .update(k.sourceDocuments)
        .set({ status: 'APPROVED' })
        .where(eq(k.sourceDocuments.id, saved.id))
      return { ...saved, status: 'APPROVED' }
    })
  }
  await db.transaction(async (tx) => {
    await tx
      .update(k.resourceFiles)
      .set({
        status: 'READY',
        document_id: document.id,
        title: document.title,
        error_message: null,
        updated_at: new Date(),
      })
      .where(eq(k.resourceFiles.id, row.file.id))
    await tx
      .insert(k.ingestionJobs)
      .values({ kind: 'INDEX', document_id: document.id })
  })
  return document.id
}

export async function openMaterialPdf(db, fileId, headers) {
  const row = await materialSource(db, fileId)
  if (row.file.document_id) {
    const [document] = await db
      .select({ key: k.sourceDocuments.storage_key })
      .from(k.sourceDocuments)
      .where(
        and(
          eq(k.sourceDocuments.id, row.file.document_id),
          eq(k.sourceDocuments.status, 'APPROVED'),
          eq(k.sourceDocuments.visibility, 'GLOBAL'),
        ),
      )
    if (document?.key) return openOriginalPdf(document.key, headers)
  }
  const cached = await recentReferenceOriginal(row.file.source_url)
  if (cached) return openOriginalPdf(cached.Key, headers)
  return openPublisherPdf(row, { headers, maxFallbackBytes: 4 * 1024 * 1024 })
}
