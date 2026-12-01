import { Worker, Queue } from 'bullmq'
import { eq, and, ne } from 'drizzle-orm'
import { randomUUID, createHash } from 'node:crypto'
import { connectDatabase } from '../db/client.js'
import { createLogger } from '../logging/logger.js'
import * as k from '../db/knowledge-schema.js'
import { queueName, queueConnection } from './queue.js'
import {
  createSearchProvider,
  queriesFor,
  criteriaKey,
  evaluateResult,
} from './providers.js'
import {
  safeFetch,
  permittedDownload,
  validateDocumentBytes,
} from './safety.js'
import { storeOriginal, readOriginal } from './storage.js'
import { extractDocument, chunkSections } from './processing.js'
import { indexDocument } from './semantic.js'
import { tavilyConfig } from '../assistant/settings.js'
import { summarizeDocument } from '../assistant/summaries.js'
import { documentAccess } from './routes.js'
import { learnerProfiles } from '../db/schema.js'
import { resolveTextbookCatalog } from './textbooks.js'
import { ingestMaterial } from './materials.js'

const log = createLogger({ processName: 'ed-knowledge-worker' })
const { db, client } = connectDatabase(undefined, { max: 2 })
const connection = queueConnection({ worker: true })
async function update(id, changes) {
  await db
    .update(k.ingestionJobs)
    .set(changes)
    .where(eq(k.ingestionJobs.id, id))
}
export async function runJob(job) {
  const [record] = await db
    .select()
    .from(k.ingestionJobs)
    .where(eq(k.ingestionJobs.id, job.data.id))
  if (!record || ['APPROVED', 'REJECTED'].includes(record.status)) return
  await update(record.id, {
    status: 'DISCOVERING',
    processing_stage: record.kind,
    started_at: new Date(),
    error_message: null,
    retry_count: job.attemptsMade,
  })
  try {
    if (record.kind === 'MATERIAL') {
      const documentId = await ingestMaterial(db, record, async (stage) =>
        update(record.id, { processing_stage: stage }),
      )
      await update(record.id, {
        document_id: documentId,
        status: 'APPROVED',
        processing_stage: 'RETRIEVAL_READY',
        completed_at: new Date(),
      })
      return
    }
    if (record.kind === 'TEXTBOOK_CATALOG') {
      const result = await resolveTextbookCatalog(db, record, {
        onProgress: async (count) =>
          update(record.id, { processing_stage: `VERIFIED_${count}_BOOKS` }),
      })
      await update(record.id, {
        status: result?.count ? 'APPROVED' : 'FAILED',
        processing_stage: result?.status || 'SUPERSEDED',
        completed_at: new Date(),
        error_message: result?.count
          ? null
          : 'The publisher did not return verifiable textbook files. Saved references remain available.',
      })
      return
    }
    if (record.kind === 'INDEX') {
      await indexDocument(db, record.document_id)
      await update(record.id, {
        status: 'APPROVED',
        processing_stage: 'INDEXED',
        completed_at: new Date(),
      })
      return
    }
    if (record.kind === 'DISCOVER') {
      const provider = createSearchProvider(
        await tavilyConfig(db, record.requested_by),
      )
      const sources = await db.select().from(k.knowledgeSources)
      for (const query of queriesFor(record.criteria)) {
        for (const result of await provider.search(query)) {
          const verdict = evaluateResult(result, record.criteria, sources)
          await db
            .insert(k.discoveryResults)
            .values({
              query,
              query_key: criteriaKey(record.criteria),
              criteria: record.criteria,
              search_provider: provider.name,
              result_title: result.title,
              result_url: result.url,
              result_domain: new URL(result.url).hostname,
              result_snippet: result.snippet,
              source_id: verdict.source?.id,
              relevance_score: String(verdict.relevance),
              credibility_score: String(verdict.credibility),
              metadata: {
                warnings: verdict.warnings,
                publishedAt: result.publishedAt,
              },
            })
            .onConflictDoNothing()
        }
      }
      await update(record.id, {
        status: 'REVIEW_REQUIRED',
        processing_stage: 'DISCOVERY_COMPLETE',
        completed_at: new Date(),
      })
      return
    }
    let [document] = record.document_id
      ? await db
          .select()
          .from(k.sourceDocuments)
          .where(eq(k.sourceDocuments.id, record.document_id))
      : []
    if (record.kind === 'SUMMARY') {
      if (!document) throw new Error('Source document no longer exists.')
      const [profile] = await db
        .select()
        .from(learnerProfiles)
        .where(eq(learnerProfiles.user_id, record.requested_by))
      const [accessible] = await db
        .select({ id: k.sourceDocuments.id })
        .from(k.sourceDocuments)
        .where(
          and(
            eq(k.sourceDocuments.id, document.id),
            documentAccess(profile?.id),
          ),
        )
      if (!accessible) throw new Error('Source document access was revoked.')
      await summarizeDocument(db, document, record.requested_by)
      await update(record.id, {
        status: 'APPROVED',
        processing_stage: 'SUMMARIZED',
        completed_at: new Date(),
      })
      return
    }
    if (!document) {
      const [result] = await db
        .select()
        .from(k.discoveryResults)
        .where(eq(k.discoveryResults.id, record.discovery_result_id))
      if (!result?.source_id)
        throw new Error(
          'An approved source registry entry is required before acquisition.',
        )
      const [source] = await db
        .select()
        .from(k.knowledgeSources)
        .where(eq(k.knowledgeSources.id, result.source_id))
      if (!source?.is_active || source.credibility_status !== 'VERIFIED')
        throw new Error('The publisher has not been verified.')
      await update(record.id, {
        status: 'DOWNLOADING',
        processing_stage: 'ROBOTS_AND_RIGHTS',
      })
      await permittedDownload(result.result_url, source)
      const acquired = await safeFetch(result.result_url, {
        allowedHosts: source.allowed_hosts,
      })
      validateDocumentBytes(acquired.bytes, acquired.mime)
      const checksum = createHash('sha256').update(acquired.bytes).digest('hex')
      const [duplicate] = await db
        .select()
        .from(k.sourceDocuments)
        .where(
          and(
            eq(k.sourceDocuments.source_url, acquired.url),
            eq(k.sourceDocuments.checksum, checksum),
            eq(k.sourceDocuments.visibility, 'GLOBAL'),
          ),
        )
        .limit(1)
      if (duplicate) {
        await update(record.id, {
          document_id: duplicate.id,
          status:
            duplicate.status === 'APPROVED' ? 'APPROVED' : 'REVIEW_REQUIRED',
          processing_stage: 'DUPLICATE_REUSED',
          completed_at: new Date(),
        })
        return
      }
      const key = `originals/${randomUUID()}/${checksum}`
      await storeOriginal(key, acquired.bytes, acquired.mime)
      ;[document] = await db
        .insert(k.sourceDocuments)
        .values({
          source_id: source.id,
          title: result.result_title,
          document_type: 'OTHER',
          source_url: acquired.url,
          storage_key: key,
          mime_type: acquired.mime,
          checksum,
          visibility: 'GLOBAL',
          status: 'DRAFT',
          uploaded_by: record.requested_by,
          version_label: checksum.slice(0, 12),
        })
        .returning()
      await update(record.id, { document_id: document.id })
    }
    if (!document.extraction) {
      await update(record.id, {
        status: 'EXTRACTING',
        processing_stage: 'PARSING',
      })
      const extraction = await extractDocument(
        await readOriginal(document.storage_key),
        document.mime_type,
      )
      await db
        .update(k.sourceDocuments)
        .set({ extraction, warnings: extraction.warnings || [] })
        .where(eq(k.sourceDocuments.id, document.id))
      document = { ...document, extraction }
    }
    await update(record.id, {
      status: 'CLASSIFYING',
      processing_stage: 'STRUCTURED_EXTRACTION',
    })
    const classified = {
      classification: null,
      warnings: [
        'Curriculum structure requires manual publisher and page verification.',
      ],
    }
    await summarizeDocument(db, document, record.requested_by)
    const chunks = chunkSections(document.extraction.sections)
    await db.transaction(async (tx) => {
      if (chunks.length)
        for (let offset = 0; offset < chunks.length; offset += 100)
          await tx
            .insert(k.knowledgeChunks)
            .values(
              chunks
                .slice(offset, offset + 100)
                .map((chunk) => ({ ...chunk, document_id: document.id })),
            )
            .onConflictDoNothing()
      await tx
        .update(k.sourceDocuments)
        .set({
          classification: classified.classification,
          status: 'REVIEW_REQUIRED',
          warnings: [
            ...(document.extraction.warnings || []),
            ...classified.warnings,
          ],
        })
        .where(eq(k.sourceDocuments.id, document.id))
    })
    await update(record.id, {
      status: 'REVIEW_REQUIRED',
      processing_stage: 'AWAITING_APPROVAL',
      completed_at: new Date(),
    })
  } catch (error) {
    // Store bounded operational messages; never log document text, credentials or raw provider errors.
    const message =
      /^(Search provider|Document processor|Classification provider|Document exceeds|Source |Redirect |HTTPS |Too many|Redistribution|An approved|The publisher)/.test(
        error.message,
      )
        ? error.message
        : 'Document processing failed. Check service configuration and source availability.'
    await update(record.id, {
      status: 'FAILED',
      processing_stage: 'FAILED',
      error_message: message,
      completed_at: new Date(),
    })
    if (record.kind === 'MATERIAL')
      await db
        .update(k.resourceFiles)
        .set({
          status: 'FAILED',
          error_message: message,
          updated_at: new Date(),
        })
        .where(eq(k.resourceFiles.id, record.criteria.fileId))
    throw new Error(message)
  }
}
const worker = new Worker(queueName, runJob, {
  connection,
  concurrency: 1,
  limiter: { max: 60, duration: 60000 },
  maxStalledCount: 1,
})
const recoveryQueue = new Queue(queueName, { connection })
recoveryQueue.on('error', () => {})
async function recordFailure(job, message) {
  log.warn({ jobId: job?.data?.id }, message)
  if (!job?.data?.id) return
  try {
    const [record] = await db
      .select()
      .from(k.ingestionJobs)
      .where(eq(k.ingestionJobs.id, job.data.id))
    // BullMQ can fail a stalled job without invoking runJob's catch block.
    if (!record || ['APPROVED', 'REJECTED', 'FAILED'].includes(record.status))
      return
    const error =
      'Processing was interrupted. Retry this job to continue from saved progress.'
    await update(record.id, {
      status: 'FAILED',
      processing_stage: 'FAILED',
      error_message: error,
      completed_at: new Date(),
    })
    if (record.kind === 'MATERIAL')
      await db
        .update(k.resourceFiles)
        .set({ status: 'FAILED', error_message: error, updated_at: new Date() })
        .where(eq(k.resourceFiles.id, record.criteria.fileId))
  } catch {
    /* The durable job remains available for recovery after an outage. */
  }
}
// Separate single-slot lanes: a slow local embedding batch cannot stop PDF
// acquisition, while neither parsing nor embedding fans out unboundedly.
const indexQueue = new Queue(`${queueName}-index`, { connection })
indexQueue.on('error', () => {})
const indexWorker = new Worker(`${queueName}-index`, runJob, {
  connection,
  concurrency: 1,
  maxStalledCount: 1,
})
indexWorker.on('error', () => log.warn('Knowledge index queue is unavailable'))
indexWorker.on('failed', (job) => {
  void recordFailure(job, 'Knowledge indexing failed')
})
let recovering = false
async function recoverPending() {
  if (recovering) return
  recovering = true
  try {
    const pending = await db
      .select()
      .from(k.ingestionJobs)
      .where(
        and(
          eq(k.ingestionJobs.status, 'PENDING'),
          ne(k.ingestionJobs.kind, 'INDEX'),
        ),
      )
      .orderBy(k.ingestionJobs.created_at)
      .limit(20)
    const indexing = await db
      .select()
      .from(k.ingestionJobs)
      .where(
        and(
          eq(k.ingestionJobs.status, 'PENDING'),
          eq(k.ingestionJobs.kind, 'INDEX'),
        ),
      )
      .orderBy(k.ingestionJobs.created_at)
      .limit(10)
    for (const record of [...pending, ...indexing])
      await (record.kind === 'INDEX' ? indexQueue : recoveryQueue).add(
        record.kind,
        { id: record.id },
        {
          jobId: record.id,
          priority: record.kind === 'INDEX' ? 20 : 10,
          attempts: 3,
          backoff: { type: 'exponential', delay: 3000 },
          removeOnComplete: 100,
          removeOnFail: 100,
        },
      )
    await connection.set('knowledge-worker:heartbeat', Date.now(), 'EX', 90)
  } catch {
    log.warn(
      'Pending knowledge jobs will be retried after dependencies recover',
    )
  } finally {
    recovering = false
  }
}
const recoveryTimer = setInterval(recoverPending, 30000)
await recoverPending()
worker.on('failed', (job) => {
  void recordFailure(job, 'Knowledge job failed')
})
worker.on('completed', (job) =>
  log.info({ jobId: job.data.id }, 'Knowledge job completed'),
)
worker.on('error', () => log.warn('Knowledge queue connection is unavailable'))
for (const signal of ['SIGINT', 'SIGTERM'])
  process.once(signal, async () => {
    clearInterval(recoveryTimer)
    await worker.close()
    await indexWorker.close()
    await indexQueue.close()
    await recoveryQueue.close()
    connection.disconnect()
    await client.end()
  })
