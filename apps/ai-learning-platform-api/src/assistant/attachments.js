import { randomUUID, createHash } from 'node:crypto'
import { and, eq, inArray, asc, or, sql } from 'drizzle-orm'
import * as k from '../db/knowledge-schema.js'
import { chunkSections } from '../knowledge/processing.js'
import { fail } from '../http/validation.js'
import { extractiveOverview } from './summaries.js'
import {
  MAX_ATTACHMENT_BYTES,
  extractOfficeFallbackInNode,
  extractTextSections,
  isTextMime,
  resolveAttachmentMime,
  sanitizeAttachmentFilename,
  scanExtractedSections,
  validateAttachmentBuffer,
} from './attachment-security.js'

export async function extractBinaryDocument(
  bytes,
  mime,
  { fetcher = fetch } = {},
) {
  const token = process.env.KNOWLEDGE_INTERNAL_TOKEN
  const baseUrl = (
    process.env.PYTHON_SERVICE_URL || 'http://python:8000'
  ).replace(/\/$/, '')
  if (token) {
    try {
      const response = await fetcher(`${baseUrl}/internal/knowledge/extract`, {
        method: 'POST',
        signal: AbortSignal.timeout(70000),
        headers: {
          'Content-Type': 'application/octet-stream',
          'X-Document-Mime': mime,
          Authorization: `Bearer ${token}`,
        },
        body: bytes,
      })
      if (response.ok) {
        const result = await response.json()
        if (Array.isArray(result?.sections)) return result
      }
    } catch {
      if (mime === 'application/pdf') {
        throw new Error(
          'PDF extraction service is currently unavailable. Please retry or attach TXT/MD/DOCX/PPTX.',
        )
      }
    }
  }
  if (mime === 'application/pdf') {
    throw new Error(
      'PDF extraction requires the Python document processor service.',
    )
  }
  return extractOfficeFallbackInNode(bytes, mime)
}

async function readStreamWithinLimit(stream, maxBytes) {
  const chunks = []
  let total = 0
  for await (const chunk of stream) {
    total += chunk.length
    if (total > maxBytes) {
      fail('Files larger than 100 MB are not allowed.', 413)
    }
    chunks.push(chunk)
  }
  return Buffer.concat(chunks, total)
}

export function registerAttachmentRoutes(
  app,
  db,
  { resolveOwner, extract = extractBinaryDocument } = {},
) {
  app.register(async (scoped) => {
    scoped.addContentTypeParser(
      'application/octet-stream',
      (_request, payload, done) => done(null, payload),
    )

    scoped.post(
      '/api/assistant/attachments',
      {
        bodyLimit: MAX_ATTACHMENT_BYTES,
        config: { rateLimit: { max: 20, timeWindow: '15 minutes' } },
      },
      async (request, reply) => {
        const { user, profile } = await resolveOwner(request)
        let rawFilename = request.headers['x-attachment-name'] || ''
        try {
          rawFilename = decodeURIComponent(String(rawFilename))
        } catch {
          fail('Invalid attachment filename encoding.', 400)
        }
        const filename = sanitizeAttachmentFilename(rawFilename)
        if (!filename) fail('A valid attachment filename is required.', 400)

        const declaredMime = String(request.headers['x-attachment-mime'] || '')
        const mime = resolveAttachmentMime(filename, declaredMime)
        if (!mime) {
          fail(
            'Unsupported or blocked file type. Attach PDF, DOCX, PPTX, TXT, MD, CSV, or JSON files without scripts or bash formatters.',
            400,
          )
        }

        const declaredLength = Number(request.headers['content-length'])
        if (
          Number.isFinite(declaredLength) &&
          declaredLength > MAX_ATTACHMENT_BYTES
        ) {
          fail('Files larger than 100 MB are not allowed.', 413)
        }

        const bytes = await readStreamWithinLimit(
          request.body,
          MAX_ATTACHMENT_BYTES,
        )
        try {
          validateAttachmentBuffer(bytes, mime)
        } catch (error) {
          fail(error.message, 400)
        }

        let extracted
        try {
          extracted = isTextMime(mime)
            ? extractTextSections(bytes)
            : await extract(bytes, mime)
          scanExtractedSections(extracted.sections || [])
        } catch (error) {
          fail(
            error.message || 'Attached file could not be safely processed.',
            400,
          )
        }

        const checksum = createHash('sha256').update(bytes).digest('hex')
        const [existing] = await db
          .select()
          .from(k.sourceDocuments)
          .where(
            and(
              eq(k.sourceDocuments.owner_learner_profile_id, profile.id),
              eq(k.sourceDocuments.document_type, 'CHAT_ATTACHMENT'),
              eq(k.sourceDocuments.checksum, checksum),
            ),
          )
          .limit(1)

        if (existing) {
          return reply.code(200).send({
            id: existing.id,
            name: existing.original_filename || existing.title,
            mime: existing.mime_type,
            size: bytes.length,
            pages: existing.extraction?.sections?.length || 0,
            warnings: existing.warnings || [],
          })
        }

        const chunks = chunkSections(extracted.sections || [], 1800)
        const document = await db.transaction(async (tx) => {
          const [created] = await tx
            .insert(k.sourceDocuments)
            .values({
              id: randomUUID(),
              title: filename,
              original_filename: filename,
              document_type: 'CHAT_ATTACHMENT',
              storage_key: null,
              mime_type: mime,
              checksum,
              visibility: 'PRIVATE',
              owner_learner_profile_id: profile.id,
              uploaded_by: user.id,
              status: 'APPROVED',
              extraction: {
                sections: extracted.sections || [],
                warnings: extracted.warnings || [],
                byteLength: bytes.length,
              },
              classification: {
                conversationIds: [],
                byteLength: bytes.length,
              },
              warnings: extracted.warnings || [],
            })
            .returning()
          if (chunks.length) {
            await tx.insert(k.knowledgeChunks).values(
              chunks.map((chunk) => ({
                ...chunk,
                document_id: created.id,
              })),
            )
          }
          return created
        })

        return reply.code(201).send({
          id: document.id,
          name: filename,
          mime,
          size: bytes.length,
          pages: extracted.sections?.length || 0,
          warnings: extracted.warnings || [],
        })
      },
    )
  })
}

export async function linkAttachmentsToConversation(
  tx,
  profileId,
  conversationId,
  attachmentIds = [],
) {
  if (!attachmentIds.length || !profileId) return []
  const uniqueIds = [...new Set(attachmentIds)]
  const rows = await tx
    .select()
    .from(k.sourceDocuments)
    .where(
      and(
        eq(k.sourceDocuments.owner_learner_profile_id, profileId),
        eq(k.sourceDocuments.document_type, 'CHAT_ATTACHMENT'),
        inArray(k.sourceDocuments.id, uniqueIds),
      ),
    )
  if (rows.length !== uniqueIds.length) {
    fail('One or more attached files were not found.', 404)
  }
  const linked = []
  for (const doc of rows) {
    const existingIds = Array.isArray(doc.classification?.conversationIds)
      ? doc.classification.conversationIds
      : []
    const nextIds = existingIds.includes(conversationId)
      ? existingIds
      : [...existingIds, conversationId]
    await tx
      .update(k.sourceDocuments)
      .set({
        classification: {
          ...(doc.classification || {}),
          conversationIds: nextIds,
        },
      })
      .where(eq(k.sourceDocuments.id, doc.id))
    linked.push({
      id: doc.id,
      name: doc.original_filename || doc.title,
      size: doc.classification?.byteLength ?? null,
    })
  }
  return linked
}

export async function detachAttachmentsFromConversations(
  tx,
  profileId,
  conversationIds = [],
) {
  if (!profileId || !conversationIds.length) return
  const removed = new Set(conversationIds)
  const candidates = await tx
    .select({
      id: k.sourceDocuments.id,
      classification: k.sourceDocuments.classification,
    })
    .from(k.sourceDocuments)
    .where(
      and(
        eq(k.sourceDocuments.owner_learner_profile_id, profileId),
        eq(k.sourceDocuments.document_type, 'CHAT_ATTACHMENT'),
        or(
          ...conversationIds.map(
            (cid) =>
              sql`${k.sourceDocuments.classification}->'conversationIds' @> ${JSON.stringify([cid])}::jsonb`,
          ),
        ),
      ),
    )
  for (const doc of candidates) {
    const existingIds = Array.isArray(doc.classification?.conversationIds)
      ? doc.classification.conversationIds
      : []
    const remaining = existingIds.filter((cid) => !removed.has(cid))
    if (remaining.length) {
      await tx
        .update(k.sourceDocuments)
        .set({
          classification: {
            ...(doc.classification || {}),
            conversationIds: remaining,
          },
        })
        .where(eq(k.sourceDocuments.id, doc.id))
    } else {
      await tx
        .delete(k.sourceDocuments)
        .where(eq(k.sourceDocuments.id, doc.id))
    }
  }
}

export async function retrieveAttachmentContext(
  db,
  profileId,
  conversationId,
  attachmentIds = [],
  query = '',
  { selectedOnly = false } = {},
) {
  if (!profileId) return { passages: [], overviews: [] }
  const uniqueIds = [...new Set(attachmentIds)]
  const conversationMatch = conversationId
    ? sql`${k.sourceDocuments.classification}->'conversationIds' @> ${JSON.stringify([conversationId])}::jsonb`
    : undefined
  const scopeFilter = uniqueIds.length
    ? conversationMatch && !selectedOnly
      ? or(inArray(k.sourceDocuments.id, uniqueIds), conversationMatch)
      : inArray(k.sourceDocuments.id, uniqueIds)
    : conversationMatch
  if (!scopeFilter) return { passages: [], overviews: [] }

  const attachedDocs = await db
    .select()
    .from(k.sourceDocuments)
    .where(
      and(
        eq(k.sourceDocuments.owner_learner_profile_id, profileId),
        eq(k.sourceDocuments.document_type, 'CHAT_ATTACHMENT'),
        scopeFilter,
      ),
    )
  if (!attachedDocs.length) return { passages: [], overviews: [] }

  const docIds = attachedDocs.map((doc) => doc.id)
  const terms = (
    String(query)
      .toLowerCase()
      .match(/[\p{L}\p{M}\p{N}]+/gu) || []
  )
    .filter((word) => word.length > 2)
    .slice(0, 16)
  const search = terms.map((term) => `'${term}'`).join(' | ')

  const projection = {
    id: k.knowledgeChunks.id,
    text: k.knowledgeChunks.chunk_content,
    page: k.knowledgeChunks.page_number,
    documentId: k.sourceDocuments.id,
    title: k.sourceDocuments.title,
    url: k.sourceDocuments.source_url,
  }

  const matched = search
    ? await db
        .select(projection)
        .from(k.knowledgeChunks)
        .innerJoin(
          k.sourceDocuments,
          eq(k.sourceDocuments.id, k.knowledgeChunks.document_id),
        )
        .where(
          and(
            inArray(k.knowledgeChunks.document_id, docIds),
            sql`${k.knowledgeChunks.search_vector} @@ to_tsquery('simple', ${search})`,
          ),
        )
        .orderBy(
          sql`ts_rank(${k.knowledgeChunks.search_vector}, to_tsquery('simple', ${search})) DESC`,
        )
        .limit(8)
    : []

  const leadingPerDoc = await Promise.all(
    docIds.slice(0, 5).map((docId) =>
      db
        .select(projection)
        .from(k.knowledgeChunks)
        .innerJoin(
          k.sourceDocuments,
          eq(k.sourceDocuments.id, k.knowledgeChunks.document_id),
        )
        .where(eq(k.knowledgeChunks.document_id, docId))
        .orderBy(asc(k.knowledgeChunks.chunk_index))
        .limit(4),
    ),
  )

  const seen = new Set()
  const passages = []
  for (const row of [...matched, ...leadingPerDoc.flat()]) {
    if (seen.has(row.id)) continue
    seen.add(row.id)
    passages.push(row)
  }

  const overviews = attachedDocs.map((doc) => ({
    documentId: doc.id,
    title: `Attached file: ${doc.original_filename || doc.title}`,
    text: extractiveOverview(doc.extraction?.sections || []).slice(0, 3500),
    method: 'attachment-overview',
  }))

  return { passages, overviews }
}
