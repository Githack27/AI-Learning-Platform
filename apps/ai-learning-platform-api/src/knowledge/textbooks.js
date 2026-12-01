import { and, eq, sql } from 'drizzle-orm'
import * as k from '../db/knowledge-schema.js'
import { criteriaKey } from './providers.js'
import { resolvePublisher } from './publishers.js'
import { ensureResourceFiles } from './materials.js'

export const textbookScope = (criteria) => ({
  country: 'IN',
  boardCode: criteria.boardCode.trim().toUpperCase(),
  grade: String(criteria.grade),
  educationLevel: 'SCHOOL',
  academicYear: criteria.academicYear,
  language: criteria.language.trim().toLowerCase(),
  subject: '',
  resourceTypes: ['TEXTBOOK'],
})
export const textbookKey = (criteria) => criteriaKey(textbookScope(criteria))
export async function textbookSources(db, criteria) {
  const portals = await db
    .select({ sourceId: k.learningResources.source_id })
    .from(k.learningResources)
    .where(
      and(
        eq(k.learningResources.board_code, criteria.boardCode),
        eq(k.learningResources.resource_type, 'TEXTBOOK'),
        eq(k.learningResources.is_portal, true),
        eq(k.learningResources.visibility, 'GLOBAL'),
        eq(k.learningResources.status, 'APPROVED'),
      ),
    )
    .limit(100)
  const ids = new Set(portals.map((portal) => portal.sourceId))
  const sources = await db
    .select()
    .from(k.knowledgeSources)
    .where(
      and(
        eq(k.knowledgeSources.is_active, true),
        eq(k.knowledgeSources.credibility_status, 'VERIFIED'),
      ),
    )
    .limit(200)
  return sources
    .filter(
      (source) =>
        ids.has(source.id) &&
        (source.board_codes.includes(criteria.boardCode) ||
          source.board_codes.includes('*')) &&
        (!/ncert\.nic\.in/.test(new URL(source.source_url).hostname) ||
          criteria.boardCode === 'CBSE'),
    )
    .slice(0, 3)
}
export async function textbookCatalogState(db, criteria) {
  const [catalog] = await db
    .select()
    .from(k.textbookCatalogs)
    .where(eq(k.textbookCatalogs.cache_key, textbookKey(criteria)))
  const supported = (await textbookSources(db, criteria)).length > 0
  return {
    key: textbookKey(criteria),
    supported,
    status: catalog?.status || 'MISSING',
    jobId: catalog?.job_id || null,
    resourceCount: catalog?.resource_count || 0,
    checkedAt: catalog?.checked_at || null,
    refreshAfter: catalog?.refresh_after || null,
    error: catalog?.error_message || null,
    stale:
      !!catalog?.refresh_after && new Date(catalog.refresh_after) < new Date(),
  }
}
export async function ensureTextbookCatalog(db, criteria, userId) {
  const scope = textbookScope(criteria),
    key = textbookKey(criteria)
  return db.transaction(async (tx) => {
    await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${key}))`)
    const [existing] = await tx
      .select()
      .from(k.textbookCatalogs)
      .where(eq(k.textbookCatalogs.cache_key, key))
    if (
      existing &&
      (existing.status === 'PENDING' ||
        (existing.status === 'RESOLVING' &&
          Date.now() - new Date(existing.updated_at).getTime() < 15 * 60000) ||
        (existing.refresh_after &&
          new Date(existing.refresh_after) > new Date()))
    )
      return { ...existing, reused: true }
    const [job] = await tx
      .insert(k.ingestionJobs)
      .values({
        kind: 'TEXTBOOK_CATALOG',
        criteria: scope,
        requested_by: userId,
      })
      .returning()
    const [catalog] = await tx
      .insert(k.textbookCatalogs)
      .values({
        cache_key: key,
        criteria: scope,
        job_id: job.id,
        status: 'PENDING',
      })
      .onConflictDoUpdate({
        target: k.textbookCatalogs.cache_key,
        set: {
          job_id: job.id,
          status: 'PENDING',
          updated_at: new Date(),
          error_message: null,
        },
      })
      .returning()
    return { ...catalog, reused: false }
  })
}
export async function resolveTextbookCatalog(
  db,
  job,
  { fetcher, resolver = resolvePublisher, onProgress = async () => {} } = {},
) {
  const criteria = job.criteria,
    key = textbookKey(criteria)
  const [catalog] = await db
    .select()
    .from(k.textbookCatalogs)
    .where(eq(k.textbookCatalogs.cache_key, key))
  if (!catalog || catalog.job_id !== job.id) return
  await db
    .update(k.textbookCatalogs)
    .set({ status: 'RESOLVING', updated_at: new Date() })
    .where(eq(k.textbookCatalogs.cache_key, key))
  const sources = await textbookSources(db, criteria)
  let count = 0,
    partial = false
  for (const source of sources) {
    try {
      const result = await resolver(source, criteria, {
        fetcher,
        onBook: async (book) => {
          // Publisher adapters produce verifiable files, not unreviewed search snippets.
          const [resource] = await db
            .insert(k.learningResources)
            .values({
              title: book.title,
              description: book.metadata.editionNote,
              resource_type: 'TEXTBOOK',
              source_id: source.id,
              external_url: book.url,
              board_code: criteria.boardCode,
              grade: criteria.grade,
              academic_year: 'ANY',
              language_code: criteria.language,
              subject: book.subject,
              metadata: book.metadata,
              is_portal: false,
              visibility: 'GLOBAL',
              status: 'APPROVED',
              approved_at: new Date(),
            })
            .onConflictDoUpdate({
              target: [
                k.learningResources.external_url,
                k.learningResources.board_code,
                k.learningResources.grade,
                k.learningResources.academic_year,
                k.learningResources.language_code,
              ],
              targetWhere: sql`${k.learningResources.source_document_id} IS NULL`,
              set: {
                title: book.title,
                description: book.metadata.editionNote,
                metadata: book.metadata,
                subject: book.subject,
                status: 'APPROVED',
                is_portal: false,
                approved_at: new Date(),
              },
            })
            .returning()
          count++
          await ensureResourceFiles(db, resource, job.requested_by)
          await db
            .update(k.textbookCatalogs)
            .set({ resource_count: count, updated_at: new Date() })
            .where(eq(k.textbookCatalogs.cache_key, key))
          await onProgress(count)
          if (
            source.access_mode === 'DOWNLOAD_ALLOWED' &&
            source.license_name &&
            source.license_url
          ) {
            const [result] = await db
              .insert(k.discoveryResults)
              .values({
                query: 'Verified publisher catalogue',
                query_key: key,
                criteria: { ...criteria, resourceTypes: ['TEXTBOOK'] },
                search_provider: 'PUBLISHER_CATALOGUE',
                result_title: book.title,
                result_url: book.url,
                result_domain: new URL(book.url).hostname,
                source_id: source.id,
                verification_status: 'VERIFIED',
                metadata: { catalogueResourceId: resource.id },
                detected_content_type: 'application/pdf',
              })
              .onConflictDoNothing()
              .returning()
            if (result)
              await db.insert(k.ingestionJobs).values({
                kind: 'ACQUIRE',
                discovery_result_id: result.id,
                requested_by: job.requested_by,
              })
          }
        },
      })
      partial ||= result.partial
    } catch {
      partial = true
    }
  }
  const status = count ? (partial ? 'PARTIAL' : 'READY') : 'FAILED',
    checked = new Date(),
    refresh = new Date(
      Date.now() + (count ? (partial ? 1 : 30) * 86400000 : 3600000),
    )
  await db
    .update(k.textbookCatalogs)
    .set({
      status,
      resource_count: count,
      checked_at: checked,
      refresh_after: refresh,
      updated_at: checked,
      error_message: count
        ? null
        : 'No direct textbook files could be verified from this publisher. Existing references remain available; the catalogue will be retried later.',
    })
    .where(
      and(
        eq(k.textbookCatalogs.cache_key, key),
        eq(k.textbookCatalogs.job_id, job.id),
      ),
    )
  return { status, count }
}
