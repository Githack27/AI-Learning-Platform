import { and, or, eq, ne, inArray, desc, sql } from 'drizzle-orm'
import { z } from 'zod'
import { randomUUID, createHash } from 'node:crypto'
import * as k from '../db/knowledge-schema.js'
import * as t from '../db/schema.js'
import { authenticatedUser } from '../auth/routes.js'
import { parse, fail } from '../http/validation.js'
import {
  criteriaSchema,
  classificationSchema,
  validateEvidence,
  resourceTypes,
} from './contracts.js'
import { criteriaKey, createSearchProvider } from './providers.js'
import { createKnowledgeQueue } from './queue.js'
import { normalizeUrl, matchesHost, validateDocumentBytes } from './safety.js'
import { storeOriginal, readOriginal, openOriginalPdf } from './storage.js'
import { semanticIds, reciprocalRankFuse } from './semantic.js'
import { tavilyConfig } from '../assistant/settings.js'
import { ensureResourceFiles, openMaterialPdf } from './materials.js'
import { sendPdfStream } from './pdf-response.js'
import {
  textbookCatalogState,
  ensureTextbookCatalog,
  textbookSources,
} from './textbooks.js'

const uuidSchema = z.string().uuid()
export function academicYear(now = new Date()) {
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Asia/Kolkata',
    year: 'numeric',
    month: 'numeric',
  }).formatToParts(now)
  const year =
    Number(parts.find((p) => p.type === 'year').value) -
    (Number(parts.find((p) => p.type === 'month').value) < 4 ? 1 : 0)
  return `${year}-${String((year + 1) % 100).padStart(2, '0')}`
}
export const adminEmailAllowed = (
  email,
  configured = process.env.KNOWLEDGE_ADMIN_EMAILS || '',
) =>
  configured
    .split(',')
    .map((value) => value.trim().toLowerCase())
    .filter(Boolean)
    .includes(email.toLowerCase())
export function adminUserAllowed(
  user,
  {
    userIds = process.env.KNOWLEDGE_ADMIN_USER_IDS || '',
    emails = process.env.KNOWLEDGE_ADMIN_EMAILS || '',
  } = {},
) {
  return (
    userIds
      .split(',')
      .map((id) => id.trim())
      .filter(Boolean)
      .includes(user.id) ||
    (user.is_email_verified === true && adminEmailAllowed(user.email, emails))
  )
}
export const documentAccess = (profileId) =>
  or(
    and(
      eq(k.sourceDocuments.visibility, 'GLOBAL'),
      eq(k.sourceDocuments.status, 'APPROVED'),
    ),
    eq(k.sourceDocuments.owner_learner_profile_id, profileId),
    and(
      eq(k.sourceDocuments.visibility, 'SHARED'),
      sql`exists (select 1 from document_shares ds where ds.document_id = ${k.sourceDocuments.id} and ds.learner_profile_id = ${profileId})`,
    ),
  )

export function registerKnowledgeRoutes(
  app,
  db,
  { queueFactory = createKnowledgeQueue } = {},
) {
  let connection
  let uploadInFlight = false
  let fileResponses = 0
  const takeFileSlot = (request) => {
    if (fileResponses >= 6)
      fail('The document reader is busy. Please retry shortly.', 429)
    fileResponses++
    request.knowledgeFileSlot = true
  }
  const releaseFile = (request) => {
    if (request.knowledgeFileSlot) {
      request.knowledgeFileSlot = false
      fileResponses--
    }
  }
  app.addHook('onResponse', async (request) => releaseFile(request))
  app.addHook('onRequestAbort', async (request) => {
    request.knowledgeFileAborted = true
    if (!request.knowledgeFileReading) releaseFile(request)
  })
  const readFileForRequest = async (request, load) => {
    takeFileSlot(request)
    request.knowledgeFileReading = true
    try {
      const result = await load()
      result.body?.once('close', () => releaseFile(request))
      return result
    } finally {
      request.knowledgeFileReading = false
      if (request.knowledgeFileAborted) releaseFile(request)
    }
  }
  const releaseUpload = (request) => {
    if (request.knowledgeUploadSlot) {
      request.knowledgeUploadSlot = false
      uploadInFlight = false
    }
  }
  app.addHook('onRequestAbort', async (request) => releaseUpload(request))
  const queue = () => (connection ??= queueFactory()).queue
  app.addHook('onClose', async () => {
    if (connection) await connection.close()
  })
  async function identity(request, admin = false) {
    const user = await authenticatedUser(db, request)
    if (admin && !adminUserAllowed(user))
      fail('Knowledge administrator access is required.', 403)
    const [profile] = await db
      .select()
      .from(t.learnerProfiles)
      .where(eq(t.learnerProfiles.user_id, user.id))
    if (!profile) fail('Learner profile not found.', 409)
    return { user, profile }
  }
  async function criteria(value) {
    const parsed = parse(criteriaSchema, value)
    const [board] = await db
      .select()
      .from(t.educationBoards)
      .where(
        and(
          eq(t.educationBoards.code, parsed.boardCode),
          eq(t.educationBoards.is_active, true),
        ),
      )
    if (!board) fail('Choose an available education board.', 400)
    return {
      ...parsed,
      board: board.name,
      resourceTypes: [...new Set(parsed.resourceTypes)].sort(),
    }
  }
  async function enqueue(kind, values, userId) {
    const [job] = await db
      .insert(k.ingestionJobs)
      .values({ kind, ...values, requested_by: userId })
      .returning()
    try {
      await queue().add(kind, { id: job.id }, { jobId: job.id })
    } catch {
      fail(
        'The job is saved and will be queued when the worker reconnects.',
        503,
      )
    }
    return job
  }
  app.get('/api/syllabus/context', async (request) => {
    const { user, profile } = await identity(request)
    const [school] = await db
      .select({
        boardCode: t.educationBoards.code,
        board: t.educationBoards.name,
        grade: t.schoolClasses.code,
        academicStart: t.schoolDetails.academic_start_year,
        academicEnd: t.schoolDetails.academic_end_year,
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
      .where(eq(t.schoolDetails.learner_profile_id, profile.id))
    const [pref] = await db
      .select({ language: t.languages.name })
      .from(t.userPreferences)
      .leftJoin(
        t.languages,
        eq(t.languages.id, t.userPreferences.preferred_language_id),
      )
      .where(eq(t.userPreferences.learner_profile_id, profile.id))
    return {
      criteria: school
        ? {
            country: 'IN',
            boardCode: school.boardCode,
            board: school.board,
            grade: school.grade.replace('CLASS_', ''),
            educationLevel: 'SCHOOL',
            academicYear:
              school.academicStart &&
              school.academicEnd === school.academicStart + 1
                ? `${school.academicStart}-${String(school.academicEnd % 100).padStart(2, '0')}`
                : academicYear(),
            language: pref?.language || 'English',
            subject: '',
            resourceTypes: ['SYLLABUS', 'TEXTBOOK'],
          }
        : null,
      isAdmin: adminUserAllowed(user),
      discoveryAvailable: createSearchProvider(await tavilyConfig(db, user.id))
        .configured,
    }
  })
  app.get('/api/syllabus/resources', async (request) => {
    const { user, profile } = await identity(request)
    const filter = await criteria(request.query)
    const rows = await db
      .select({
        resource: k.learningResources,
        publisher: k.knowledgeSources.name,
        sourceStatus: k.knowledgeSources.credibility_status,
      })
      .from(k.learningResources)
      .leftJoin(
        k.knowledgeSources,
        eq(k.knowledgeSources.id, k.learningResources.source_id),
      )
      .where(
        and(
          eq(k.learningResources.status, 'APPROVED'),
          or(
            eq(k.learningResources.visibility, 'GLOBAL'),
            eq(k.learningResources.owner_learner_profile_id, profile.id),
          ),
          eq(k.learningResources.board_code, filter.boardCode),
          inArray(k.learningResources.grade, [filter.grade, 'ANY']),
          inArray(k.learningResources.academic_year, [
            filter.academicYear,
            'ANY',
          ]),
          sql`lower(${k.learningResources.language_code}) IN (${filter.language.toLowerCase()},'any')`,
          inArray(k.learningResources.resource_type, filter.resourceTypes),
          filter.subject
            ? sql`(${k.learningResources.is_portal} OR ${k.learningResources.subject} ILIKE ${'%' + filter.subject.replace(/[\\%_]/g, '\\$&') + '%'} OR (${k.learningResources.subject} IS NULL AND ${k.learningResources.title} ILIKE ${'%' + filter.subject.replace(/[\\%_]/g, '\\$&') + '%'}))`
            : undefined,
        ),
      )
      .orderBy(
        k.learningResources.is_portal,
        desc(k.learningResources.approved_at),
      )
      .limit(100)
    const resources = []
    for (const { resource, ...source } of rows) {
      const files = await ensureResourceFiles(db, resource, user.id)
      resources.push({
        ...resource,
        ...source,
        files: files.map((file) => ({
          position: file.position,
          title: file.title,
          status: file.status,
          documentId: file.document_id,
          url: `/api/syllabus/resources/${resource.id}/files/${file.position}`,
        })),
      })
    }
    return {
      criteria: filter,
      textbookCatalog: await textbookCatalogState(db, filter),
      resources,
      discoveryAvailable: createSearchProvider(await tavilyConfig(db, user.id))
        .configured,
    }
  })
  app.post(
    '/api/syllabus/textbooks/resolve',
    { config: { rateLimit: { max: 12, timeWindow: '1 minute' } } },
    async (request, reply) => {
      const { user } = await identity(request)
      const filter = await criteria(request.body)
      if (!(await textbookSources(db, filter)).length)
        fail(
          'No verified textbook publisher is registered for this board yet.',
          409,
        )
      const catalog = await ensureTextbookCatalog(db, filter, user.id)
      if (catalog.status === 'PENDING')
        try {
          await queue().add(
            'TEXTBOOK_CATALOG',
            { id: catalog.job_id },
            { jobId: catalog.job_id },
          )
        } catch {
          /* Durable jobs are recovered by the worker. */
        }
      return reply
        .code(['PENDING', 'RESOLVING'].includes(catalog.status) ? 202 : 200)
        .send({
          id: catalog.job_id,
          status: catalog.status,
          reused: catalog.reused,
          key: catalog.cache_key,
          message: catalog.reused
            ? 'Using the shared textbook catalogue for this curriculum.'
            : 'Finding textbooks on the official publisher site. Verified references are saved for all learners.',
        })
    },
  )
  app.post(
    '/api/syllabus/discover',
    { config: { rateLimit: { max: 4, timeWindow: '1 hour' } } },
    async (request, reply) => {
      const { user } = await identity(request)
      const filter = await criteria(request.body)
      if (!createSearchProvider(await tavilyConfig(db, user.id)).configured)
        fail(
          'Add your Tavily key in Assistant settings to use live discovery. Official publisher links are available below.',
          503,
        )
      // Transaction-scoped lock deduplicates concurrent requests, including across API replicas.
      const job = await db.transaction(async (tx) => {
        const key = criteriaKey(filter)
        await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${key}))`)
        const [cached] = await tx
          .select()
          .from(k.ingestionJobs)
          .where(
            and(
              eq(k.ingestionJobs.kind, 'DISCOVER'),
              sql`${k.ingestionJobs.criteria} = ${JSON.stringify(filter)}::jsonb`,
              sql`${k.ingestionJobs.created_at} > now() - interval '24 hours'`,
              sql`${k.ingestionJobs.status} NOT IN ('FAILED','REJECTED')`,
            ),
          )
          .orderBy(desc(k.ingestionJobs.created_at))
          .limit(1)
        if (cached) return cached
        const [created] = await tx
          .insert(k.ingestionJobs)
          .values({ kind: 'DISCOVER', criteria: filter, requested_by: user.id })
          .returning()
        return created
      })
      if (job.status === 'PENDING')
        try {
          await queue().add('DISCOVER', { id: job.id }, { jobId: job.id })
        } catch {
          fail(
            'Discovery is queued for processing when the worker reconnects.',
            503,
          )
        }
      return reply.code(202).send({
        id: job.id,
        status: job.status,
        message:
          'Discovery is queued. New results are reviewed before publication.',
      })
    },
  )
  app.get('/api/knowledge/jobs/:id', async (request) => {
    const { user } = await identity(request)
    const [job] = await db
      .select()
      .from(k.ingestionJobs)
      .where(eq(k.ingestionJobs.id, parse(uuidSchema, request.params.id)))
    if (!job) fail('Job not found.', 404)
    if (!adminUserAllowed(user) && job.requested_by !== user.id) {
      if (!['DISCOVER', 'TEXTBOOK_CATALOG'].includes(job.kind))
        fail('Job not found.', 404)
      // Cached discovery work is shared; requester identity and criteria are not.
      return {
        id: job.id,
        status: job.status,
        processing_stage: job.processing_stage,
        error_message: job.error_message,
        completed_at: job.completed_at,
      }
    }
    return job
  })
  app.get(
    '/api/syllabus/resources/:id/files/:position',
    {
      config: { rateLimit: { max: 90, timeWindow: '1 minute' } },
    },
    async (request, reply) => {
      const { user } = await identity(request)
      const id = parse(uuidSchema, request.params.id)
      const position = parse(
        z.coerce.number().int().min(1).max(500),
        request.params.position,
      )
      const [resource] = await db
        .select()
        .from(k.learningResources)
        .where(
          and(
            eq(k.learningResources.id, id),
            eq(k.learningResources.status, 'APPROVED'),
            eq(k.learningResources.visibility, 'GLOBAL'),
          ),
        )
      if (!resource) fail('Resource not found.', 404)
      const files = await ensureResourceFiles(db, resource, user.id)
      const file = files.find((candidate) => candidate.position === position)
      if (!file) fail('Chapter not found.', 404)
      try {
        const fileStream = await readFileForRequest(request, () =>
          openMaterialPdf(db, file.id, {
            range: request.headers.range,
            ifRange: request.headers['if-range'],
          }),
        )
        return sendPdfStream(reply, fileStream, `${file.title}.pdf`)
      } catch (error) {
        if (error.statusCode) throw error
        fail(
          'The publisher PDF is temporarily unavailable. Please retry shortly.',
          502,
        )
      }
    },
  )
  app.get('/api/knowledge/documents/:id', async (request, reply) => {
    const { user, profile } = await identity(request)
    const [document] = await db
      .select()
      .from(k.sourceDocuments)
      .where(
        and(
          eq(k.sourceDocuments.id, parse(uuidSchema, request.params.id)),
          or(
            documentAccess(profile.id),
            adminUserAllowed(user)
              ? eq(k.sourceDocuments.visibility, 'GLOBAL')
              : undefined,
          ),
        ),
      )
    if (!document) fail('Document not found.', 404)
    reply.header('Cache-Control', 'private, no-store')
    return { ...document, storage_key: undefined }
  })
  app.get('/api/knowledge/documents/:id/file', async (request, reply) => {
    const { user, profile } = await identity(request)
    const [document] = await db
      .select({
        title: k.sourceDocuments.title,
        mime_type: k.sourceDocuments.mime_type,
        storage_key: k.sourceDocuments.storage_key,
      })
      .from(k.sourceDocuments)
      .where(
        and(
          eq(k.sourceDocuments.id, parse(uuidSchema, request.params.id)),
          or(
            documentAccess(profile.id),
            adminUserAllowed(user)
              ? eq(k.sourceDocuments.visibility, 'GLOBAL')
              : undefined,
          ),
        ),
      )
    if (!document?.storage_key) fail('Document not found.', 404)
    if (document.mime_type === 'application/pdf') {
      const fileStream = await readFileForRequest(request, () =>
        openOriginalPdf(document.storage_key, {
          range: request.headers.range,
          ifRange: request.headers['if-range'],
        }),
      )
      return sendPdfStream(reply, fileStream, `${document.title}.pdf`)
    }
    const bytes = await readFileForRequest(request, () =>
      readOriginal(document.storage_key),
    )
    reply
      .header('Cache-Control', 'private, no-store')
      .header('Content-Disposition', 'attachment; filename="learning-resource"')
      .type('application/octet-stream')
    return reply.send(bytes)
  })
  app.post(
    '/api/knowledge/uploads',
    {
      bodyLimit: 29 * 1024 * 1024,
      onRequest: async (request) => {
        await identity(request)
        if (uploadInFlight)
          fail(
            'Another document upload is in progress. Please try again shortly.',
            503,
          )
        request.knowledgeUploadSlot = true
        uploadInFlight = true
      },
      onResponse: async (request) => releaseUpload(request),
      config: { rateLimit: { max: 6, timeWindow: '1 hour' } },
    },
    async (request, reply) => {
      const { user, profile } = await identity(request)
      const body = parse(
        z
          .object({
            title: z.string().trim().min(1).max(200),
            filename: z.string().max(200),
            mime: z.enum([
              'application/pdf',
              'text/plain',
              'text/html',
              'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
              'application/vnd.openxmlformats-officedocument.presentationml.presentation',
            ]),
            content: z
              .string()
              .min(1)
              .max(28 * 1024 * 1024)
              .regex(/^[A-Za-z0-9+/]*={0,2}$/),
          })
          .strict(),
        request.body,
      )
      const bytes = Buffer.from(body.content, 'base64')
      if (!bytes.length || bytes.length > 20 * 1024 * 1024)
        fail('Files must be between 1 byte and 20 MB.', 400)
      try {
        validateDocumentBytes(bytes, body.mime)
      } catch (error) {
        fail(error.message, 400)
      }
      const checksum = createHash('sha256').update(bytes).digest('hex')
      const [duplicate] = await db
        .select()
        .from(k.sourceDocuments)
        .where(
          and(
            eq(k.sourceDocuments.owner_learner_profile_id, profile.id),
            eq(k.sourceDocuments.checksum, checksum),
          ),
        )
        .limit(1)
      if (duplicate)
        return reply.code(200).send({
          id: duplicate.id,
          message: 'This document is already in your private library.',
        })
      const key = `private/${profile.id}/${randomUUID()}/${checksum}`
      await storeOriginal(key, bytes, body.mime)
      const [document] = await db
        .insert(k.sourceDocuments)
        .values({
          title: body.title,
          original_filename: body.filename,
          document_type: 'OTHER',
          storage_key: key,
          mime_type: body.mime,
          checksum,
          visibility: 'PRIVATE',
          owner_learner_profile_id: profile.id,
          uploaded_by: user.id,
        })
        .returning()
      const job = await enqueue(
        'PROCESS',
        { document_id: document.id },
        user.id,
      )
      return reply.code(202).send({ id: document.id, jobId: job.id })
    },
  )
  app.post('/api/knowledge/documents/:id/share', async (request) => {
    const { user, profile } = await identity(request)
    const id = parse(uuidSchema, request.params.id)
    const { learnerProfileId } = parse(
      z.object({ learnerProfileId: uuidSchema }).strict(),
      request.body,
    )
    await db.transaction(async (tx) => {
      const [document] = await tx
        .select()
        .from(k.sourceDocuments)
        .where(
          and(
            eq(k.sourceDocuments.id, id),
            eq(k.sourceDocuments.owner_learner_profile_id, profile.id),
          ),
        )
      if (!document) fail('Document not found.', 404)
      await tx
        .insert(k.documentShares)
        .values({ document_id: id, learner_profile_id: learnerProfileId })
        .onConflictDoNothing()
      await tx
        .update(k.sourceDocuments)
        .set({ visibility: 'SHARED' })
        .where(eq(k.sourceDocuments.id, id))
    })
    return { message: 'Shared with the selected learner.' }
  })
  app.delete(
    '/api/knowledge/documents/:id/share/:profileId',
    async (request) => {
      const { user, profile } = await identity(request)
      const id = parse(uuidSchema, request.params.id)
      const [document] = await db
        .select()
        .from(k.sourceDocuments)
        .where(
          and(
            eq(k.sourceDocuments.id, id),
            eq(k.sourceDocuments.owner_learner_profile_id, profile.id),
          ),
        )
      if (!document) fail('Document not found.', 404)
      await db
        .delete(k.documentShares)
        .where(
          and(
            eq(k.documentShares.document_id, id),
            eq(
              k.documentShares.learner_profile_id,
              parse(uuidSchema, request.params.profileId),
            ),
          ),
        )
      return { message: 'Sharing revoked.' }
    },
  )
  app.get('/api/admin/knowledge', async (request) => {
    const { profile } = await identity(request, true)
    const [jobs, results, documents, sources] = await Promise.all([
      db
        .select()
        .from(k.ingestionJobs)
        .orderBy(desc(k.ingestionJobs.created_at))
        .limit(50),
      db
        .select()
        .from(k.discoveryResults)
        .orderBy(desc(k.discoveryResults.discovered_at))
        .limit(100),
      db
        .select()
        .from(k.sourceDocuments)
        .where(
          or(
            eq(k.sourceDocuments.visibility, 'GLOBAL'),
            documentAccess(profile.id),
          ),
        )
        .orderBy(desc(k.sourceDocuments.created_at))
        .limit(50),
      db.select().from(k.knowledgeSources),
    ])
    return {
      jobs,
      results,
      documents: documents.map(({ storage_key, ...row }) => row),
      sources,
    }
  })
  app.post('/api/admin/discovery/search', async (request, reply) => {
    const { user } = await identity(request, true)
    const filter = await criteria(request.body)
    if (!createSearchProvider(await tavilyConfig(db, user.id)).configured)
      fail('Add your Tavily key in Assistant settings before discovery.', 503)
    return reply
      .code(202)
      .send(await enqueue('DISCOVER', { criteria: filter }, user.id))
  })
  app.post(
    '/api/admin/discovery/results/:id/ingest',
    async (request, reply) => {
      const { user } = await identity(request, true)
      const [result] = await db
        .select()
        .from(k.discoveryResults)
        .where(eq(k.discoveryResults.id, parse(uuidSchema, request.params.id)))
      if (!result) fail('Search result not found.', 404)
      return reply
        .code(202)
        .send(
          await enqueue(
            'ACQUIRE',
            { discovery_result_id: result.id, criteria: result.criteria },
            user.id,
          ),
        )
    },
  )
  app.post('/api/admin/ingestion/jobs/:id/retry', async (request, reply) => {
    const { user } = await identity(request, true)
    const [job] = await db
      .select()
      .from(k.ingestionJobs)
      .where(eq(k.ingestionJobs.id, parse(uuidSchema, request.params.id)))
    if (!job || job.status !== 'FAILED')
      fail('Only failed jobs can be retried.', 409)
    return reply.code(202).send(
      await enqueue(
        job.kind,
        {
          document_id: job.document_id,
          discovery_result_id: job.discovery_result_id,
          criteria: job.criteria,
        },
        user.id,
      ),
    )
  })
  app.post('/api/admin/knowledge/sources', async (request) => {
    await identity(request, true)
    const body = parse(
      z
        .object({
          name: z.string().min(1).max(200),
          url: z.string().url(),
          boardCodes: z.array(z.string().max(30)).min(1).max(80),
          allowDownload: z.boolean().default(false),
          licenseName: z.string().max(200).optional(),
          licenseUrl: z.string().url().optional(),
          identityConfirmed: z.literal(true),
        })
        .strict(),
      request.body,
    )
    let url
    try {
      url = normalizeUrl(body.url)
    } catch {
      fail('Choose a public HTTP(S) publisher URL.', 400)
    }
    if (body.allowDownload && (!body.licenseName || !body.licenseUrl))
      fail(
        'Record a license name and license URL before enabling downloads.',
        400,
      )
    const [source] = await db
      .insert(k.knowledgeSources)
      .values({
        name: body.name,
        source_url: url,
        source_type: 'REVIEWED_PUBLISHER',
        allowed_hosts: [new URL(url).hostname],
        board_codes: body.boardCodes,
        access_mode: body.allowDownload ? 'DOWNLOAD_ALLOWED' : 'LINK_ONLY',
        license_name: body.licenseName,
        license_url: body.licenseUrl,
        credibility_status: 'VERIFIED',
      })
      .onConflictDoNothing()
      .returning()
    return {
      source,
      message: source ? 'Publisher added.' : 'Publisher already exists.',
    }
  })
  app.post('/api/admin/discovery/results/:id/publish-link', async (request) => {
    const { user } = await identity(request, true)
    const body = parse(
      z
        .object({
          identityConfirmed: z.literal(true),
          metadataConfirmed: z.literal(true),
          title: z.string().min(1).max(500).optional(),
          resourceType: z.enum(resourceTypes),
        })
        .strict(),
      request.body,
    )
    return db.transaction(async (tx) => {
      const [result] = await tx
        .select()
        .from(k.discoveryResults)
        .where(eq(k.discoveryResults.id, parse(uuidSchema, request.params.id)))
      if (!result) fail('Result not found.', 404)
      const sources = await tx
        .select()
        .from(k.knowledgeSources)
        .where(
          and(
            eq(k.knowledgeSources.is_active, true),
            eq(k.knowledgeSources.credibility_status, 'VERIFIED'),
          ),
        )
      const source = sources.find(
        (source) =>
          matchesHost(
            new URL(result.result_url).hostname,
            source.allowed_hosts,
          ) &&
          (source.board_codes.includes(result.criteria.boardCode) ||
            source.board_codes.includes('*')),
      )
      if (!source)
        fail('Verify and register this publisher before publishing.', 409)
      const c = result.criteria
      const [resource] = await tx
        .insert(k.learningResources)
        .values({
          title: body.title || result.result_title,
          description: result.result_snippet,
          resource_type: body.resourceType,
          external_url: result.result_url,
          source_id: source.id,
          board_code: c.boardCode,
          grade: c.grade,
          academic_year: c.academicYear,
          language_code: c.language,
          subject: c.subject || null,
          visibility: 'GLOBAL',
          status: 'APPROVED',
          approved_by: user.id,
          approved_at: new Date(),
        })
        .onConflictDoNothing()
        .returning()
      await tx
        .update(k.discoveryResults)
        .set({ verification_status: 'VERIFIED', source_id: source.id })
        .where(eq(k.discoveryResults.id, result.id))
      if (resource)
        await tx.insert(k.knowledgeReviews).values({
          resource_id: resource.id,
          reviewer_id: user.id,
          decision: 'APPROVE_LINK',
          snapshot: {
            ...c,
            title: resource.title,
            url: resource.external_url,
          },
        })
      return { resource, message: 'Official link published after review.' }
    })
  })
  app.post('/api/admin/knowledge/documents/:id/review', async (request) => {
    const { user, profile } = await identity(request, true)
    const body = parse(
      z
        .object({
          decision: z.enum(['APPROVE', 'REJECT']),
          notes: z.string().max(2000).default(''),
          criteria: criteriaSchema.optional(),
          classification: classificationSchema.optional(),
          rightsConfirmed: z.boolean().default(false),
          metadataConfirmed: z.boolean().default(false),
        })
        .strict(),
      request.body,
    )
    const docId = parse(uuidSchema, request.params.id)
    return db.transaction(async (tx) => {
      await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${docId}))`)
      const [document] = await tx
        .select()
        .from(k.sourceDocuments)
        .where(
          and(
            eq(k.sourceDocuments.id, docId),
            or(
              eq(k.sourceDocuments.visibility, 'GLOBAL'),
              documentAccess(profile.id),
            ),
          ),
        )
      if (!document || document.status !== 'REVIEW_REQUIRED')
        fail('This document is not awaiting review.', 409)
      const classification = body.classification || document.classification
      if (body.decision === 'APPROVE') {
        if (!body.metadataConfirmed)
          fail('Confirm document identity and metadata before approval.', 400)
        if (document.visibility === 'GLOBAL' && !body.rightsConfirmed)
          fail(
            'Confirm redistribution rights before publishing copied documents.',
            400,
          )
        if (document.visibility === 'GLOBAL' && !classification)
          fail('Confirm the document classification before publishing it.', 400)
        if (classification)
          try {
            validateEvidence(
              classification,
              document.extraction?.sections || [],
            )
          } catch (error) {
            fail(error.message, 400)
          }
      }
      const status = body.decision === 'APPROVE' ? 'APPROVED' : 'REJECTED'
      await tx
        .update(k.sourceDocuments)
        .set({ status, classification })
        .where(eq(k.sourceDocuments.id, docId))
      await tx
        .update(k.ingestionJobs)
        .set({ status, processing_stage: status, completed_at: new Date() })
        .where(eq(k.ingestionJobs.document_id, docId))
      await tx.insert(k.knowledgeReviews).values({
        document_id: docId,
        reviewer_id: user.id,
        decision: body.decision,
        notes: body.notes,
        snapshot: {
          classification,
          checksum: document.checksum,
          criteria: body.criteria,
          rightsConfirmed: body.rightsConfirmed,
          metadataConfirmed: body.metadataConfirmed,
        },
      })
      if (status === 'APPROVED' && body.criteria) {
        const c = await criteria(body.criteria)
        const [resource] = await tx
          .insert(k.learningResources)
          .values({
            title: document.title,
            resource_type:
              classification?.documentType || document.document_type,
            source_document_id: docId,
            source_id: document.source_id,
            external_url: document.source_url,
            board_code: c.boardCode,
            grade: c.grade,
            academic_year: c.academicYear,
            language_code: c.language,
            subject: c.subject || null,
            visibility: document.visibility,
            owner_learner_profile_id: document.owner_learner_profile_id,
            status,
            approved_by: user.id,
            approved_at: new Date(),
          })
          .returning()
        if (
          classification?.documentType === 'SYLLABUS' &&
          document.visibility === 'GLOBAL'
        ) {
          const [program] = await tx
            .select()
            .from(k.curriculumPrograms)
            .where(eq(k.curriculumPrograms.code, c.boardCode))
          const [version] = await tx
            .insert(k.curriculumVersions)
            .values({
              program_id: program.id,
              grade: c.grade,
              academic_year: c.academicYear,
              medium: c.language,
              version_label: document.checksum,
              source_document_id: docId,
              status: 'DRAFT',
            })
            .returning()
          const nodeIds = []
          for (const [index, node] of (classification.nodes || []).entries()) {
            const [saved] = await tx
              .insert(k.curriculumNodes)
              .values({
                curriculum_version_id: version.id,
                parent_id:
                  node.parentIndex === null ? null : nodeIds[node.parentIndex],
                node_type: node.type,
                title: node.title,
                display_order: index,
                source_document_id: docId,
                source_page_number: node.page,
              })
              .returning()
            nodeIds.push(saved.id)
          }
          await tx
            .update(k.curriculumVersions)
            .set({ status: 'APPROVED', approved_at: new Date() })
            .where(eq(k.curriculumVersions.id, version.id))
        }
      }
      if (
        status === 'APPROVED' &&
        document.visibility === 'GLOBAL' &&
        process.env.KNOWLEDGE_EMBEDDING_MODEL
      )
        await tx
          .insert(k.ingestionJobs)
          .values({ kind: 'INDEX', document_id: docId, requested_by: user.id })
      return { status }
    })
  })
  app.get('/api/curricula', async (request) => {
    await identity(request)
    return db
      .select()
      .from(k.curriculumVersions)
      .where(eq(k.curriculumVersions.status, 'APPROVED'))
      .limit(100)
  })
  app.get('/api/curricula/:id/structure', async (request) => {
    await identity(request)
    const [version] = await db
      .select()
      .from(k.curriculumVersions)
      .where(
        and(
          eq(k.curriculumVersions.id, parse(uuidSchema, request.params.id)),
          eq(k.curriculumVersions.status, 'APPROVED'),
        ),
      )
    if (!version) fail('Curriculum not found.', 404)
    return {
      version,
      nodes: await db
        .select()
        .from(k.curriculumNodes)
        .where(eq(k.curriculumNodes.curriculum_version_id, version.id))
        .orderBy(k.curriculumNodes.display_order),
    }
  })
  app.get('/api/knowledge/topics', async (request) => {
    await identity(request)
    return db
      .select()
      .from(k.knowledgeTopics)
      .where(eq(k.knowledgeTopics.status, 'APPROVED'))
      .limit(100)
  })
  app.get('/api/knowledge/subjects', async (request) => {
    await identity(request)
    return db.select().from(k.knowledgeSubjects).limit(100)
  })
  app.get('/api/knowledge/library', async (request) => {
    const { user, profile } = await identity(request)
    return db
      .select({
        id: k.sourceDocuments.id,
        title: k.sourceDocuments.title,
        status: k.sourceDocuments.status,
        visibility: k.sourceDocuments.visibility,
      })
      .from(k.sourceDocuments)
      .where(
        and(
          eq(k.sourceDocuments.owner_learner_profile_id, profile.id),
          ne(k.sourceDocuments.document_type, 'CHAT_ATTACHMENT'),
        ),
      )
      .orderBy(desc(k.sourceDocuments.created_at))
      .limit(100)
  })
  app.post('/api/admin/knowledge/topics', async (request) => {
    await identity(request, true)
    const body = parse(
      z
        .object({
          name: z.string().min(1).max(200),
          subjectId: uuidSchema,
          canonicalKey: z.string().min(1).max(200),
          description: z.string().max(3000).optional(),
        })
        .strict(),
      request.body,
    )
    const [topic] = await db
      .insert(k.knowledgeTopics)
      .values({
        name: body.name,
        subject_id: body.subjectId,
        canonical_key: body.canonicalKey.toLowerCase().trim(),
        description: body.description,
      })
      .onConflictDoNothing()
      .returning()
    return { topic }
  })
  app.post('/api/admin/knowledge/topic-mappings', async (request) => {
    await identity(request, true)
    const body = parse(
      z.object({ nodeId: uuidSchema, topicId: uuidSchema }).strict(),
      request.body,
    )
    await db
      .insert(k.curriculumTopicMappings)
      .values({
        curriculum_node_id: body.nodeId,
        knowledge_topic_id: body.topicId,
        mapping_type: 'REVIEWED',
        reviewed_at: new Date(),
      })
      .onConflictDoNothing()
    return { message: 'Topic mapped.' }
  })
  app.post('/api/learner/curricula', async (request) => {
    const { user, profile } = await identity(request)
    const body = parse(
      z.object({ curriculumVersionId: uuidSchema }).strict(),
      request.body,
    )
    const [version] = await db
      .select()
      .from(k.curriculumVersions)
      .where(
        and(
          eq(k.curriculumVersions.id, body.curriculumVersionId),
          eq(k.curriculumVersions.status, 'APPROVED'),
        ),
      )
    if (!version) fail('Curriculum not found.', 404)
    await db
      .insert(k.learnerCurriculumEnrollments)
      .values({
        learner_profile_id: profile.id,
        curriculum_version_id: version.id,
      })
      .onConflictDoNothing()
    return { message: 'Curriculum added to your learning.' }
  })
  app.post('/api/learning/ask', async (request) => {
    const { user, profile } = await identity(request)
    const { query } = parse(
      z.object({ query: z.string().trim().min(2).max(1000) }).strict(),
      request.body,
    )
    const projection = {
      id: k.knowledgeChunks.id,
      text: k.knowledgeChunks.chunk_content,
      page: k.knowledgeChunks.page_number,
      documentId: k.sourceDocuments.id,
      title: k.sourceDocuments.title,
      url: k.sourceDocuments.source_url,
    }
    const keyword = await db
      .select(projection)
      .from(k.knowledgeChunks)
      .innerJoin(
        k.sourceDocuments,
        eq(k.sourceDocuments.id, k.knowledgeChunks.document_id),
      )
      .where(
        and(
          documentAccess(profile.id),
          sql`${k.knowledgeChunks.search_vector} @@ plainto_tsquery('simple',${query})`,
        ),
      )
      .orderBy(
        sql`ts_rank(${k.knowledgeChunks.search_vector},plainto_tsquery('simple',${query})) DESC`,
      )
      .limit(30)
    let semantic = []
    let semanticAvailable = false
    try {
      const ids = await semanticIds(query)
      if (ids.length) {
        const rows = await db
          .select(projection)
          .from(k.knowledgeChunks)
          .innerJoin(
            k.sourceDocuments,
            eq(k.sourceDocuments.id, k.knowledgeChunks.document_id),
          )
          .where(
            and(documentAccess(profile.id), inArray(k.knowledgeChunks.id, ids)),
          )
        semantic = ids
          .map((id) => rows.find((row) => row.id === id))
          .filter(Boolean)
        semanticAvailable = true
      }
    } catch {
      /* Keyword retrieval remains available if inference/index services are unavailable. */
    }
    const passages = reciprocalRankFuse(keyword, semantic)
    return {
      answer: passages.length
        ? 'These source passages match your question.'
        : 'No approved source passages match yet.',
      citations: passages,
      semanticAvailable,
    }
  })
}
