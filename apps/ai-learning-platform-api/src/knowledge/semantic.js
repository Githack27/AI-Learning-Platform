import { createHash } from 'node:crypto'
import { eq, and, inArray, sql } from 'drizzle-orm'
import * as k from '../db/knowledge-schema.js'

const model = () => process.env.KNOWLEDGE_EMBEDDING_MODEL
const identity = () =>
  `${model()}:${process.env.KNOWLEDGE_EMBEDDING_VERSION || 'passages-v2'}`
const collection = () =>
  `knowledge_${createHash('sha256')
    .update(identity())
    .digest('hex')
    .slice(0, 12)}`
async function vectors(texts, timeout = 120000) {
  const response = await fetch(
    `${process.env.LITELLM_BASE_URL || 'http://litellm:4000/v1'}/embeddings`,
    {
      method: 'POST',
      signal: AbortSignal.timeout(timeout),
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${process.env.LITELLM_API_KEY}`,
      },
      body: JSON.stringify({ model: model(), input: texts }),
    },
  )
  if (!response.ok) throw new Error('Embedding provider is unavailable.')
  const result = await response.json()
  const rows = result.data
    ?.sort((a, b) => a.index - b.index)
    .map((row) => row.embedding)
  if (
    rows?.length !== texts.length ||
    rows.some(
      (row) =>
        !Array.isArray(row) ||
        !row.length ||
        row.length > 8192 ||
        row.length !== rows[0].length ||
        row.some((value) => !Number.isFinite(value)),
    )
  )
    throw new Error('Invalid embedding response.')
  return rows
}
async function milvus(path, body) {
  const response = await fetch(
    `${process.env.MILVUS_URI || 'http://milvus:19530'}/v2/vectordb/${path}`,
    {
      method: 'POST',
      signal: AbortSignal.timeout(15000),
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ collectionName: collection(), ...body }),
    },
  )
  if (!response.ok) throw new Error('Vector index is unavailable.')
  const data = await response.json()
  if (data.code !== 0) throw new Error('Vector index operation failed.')
  return data.data
}
export async function indexDocument(db, documentId) {
  if (!model()) return
  const [document] = await db
    .select()
    .from(k.sourceDocuments)
    .where(
      and(
        eq(k.sourceDocuments.id, documentId),
        eq(k.sourceDocuments.visibility, 'GLOBAL'),
        eq(k.sourceDocuments.status, 'APPROVED'),
      ),
    )
  if (!document) return // Private content never enters the shared model/index.
  const chunks = await db
    .select()
    .from(k.knowledgeChunks)
    .where(eq(k.knowledgeChunks.document_id, document.id))
    .orderBy(k.knowledgeChunks.chunk_index)
  let initialized = false
  // Short local batches leave gaps for interactive query embeddings instead of
  // monopolising Ollama behind a long background request.
  const batchSize = 4
  for (let offset = 0; offset < chunks.length; offset += batchSize) {
    const batch = chunks
      .slice(offset, offset + batchSize)
      .filter((chunk) => chunk.metadata.embeddingModel !== identity())
    if (!batch.length) continue
    const embeddings = await vectors(
      batch.map(
        (chunk) => `search_document: ${document.title}\n${chunk.chunk_content}`,
      ),
    )
    if (!initialized) {
      const exists = await milvus('collections/has', {})
      if (!exists.has)
        await milvus('collections/create', {
          dimension: embeddings[0].length,
          idType: 'VarChar',
          autoID: false,
          metricType: 'COSINE',
          primaryFieldName: 'id',
          vectorFieldName: 'vector',
          params: { max_length: 64, enableDynamicField: true },
          consistencyLevel: 'Strong',
        })
      initialized = true
    }
    await milvus('entities/upsert', {
      data: batch.map((chunk, index) => ({
        id: chunk.id,
        vector: embeddings[index],
        documentId: document.id,
      })),
    })
    await db
      .update(k.knowledgeChunks)
      .set({
        metadata: sql`${k.knowledgeChunks.metadata} || ${JSON.stringify({ embeddingModel: identity() })}::jsonb`,
      })
      .where(
        inArray(
          k.knowledgeChunks.id,
          batch.map((chunk) => chunk.id),
        ),
      )
  }
}
export async function semanticIds(query, { documentIds } = {}) {
  if (!model()) return []
  const exists = await milvus('collections/has', {})
  if (!exists.has) return []
  const [vector] = await vectors([`search_query: ${query}`], 15000)
  const result = await milvus('entities/search', {
    data: [vector],
    annsField: 'vector',
    limit: 30,
    outputFields: ['id'],
    ...(documentIds
      ? {
          filter: `documentId in ${JSON.stringify(documentIds.filter((id) => /^[\da-f-]{36}$/i.test(id)).slice(0, 2000))}`,
        }
      : {}),
  })
  return result
    .map((row) => row.id)
    .filter((id) => typeof id === 'string' && /^[\da-f-]{36}$/i.test(id))
}
export function reciprocalRankFuse(keyword, semantic, limit = 8) {
  const rows = new Map()
  for (const list of [keyword, semantic])
    list.forEach((row, index) => {
      const previous = rows.get(row.id)
      rows.set(row.id, {
        row,
        score: (previous?.score || 0) + 1 / (60 + index + 1),
      })
    })
  return [...rows.values()]
    .sort((a, b) => b.score - a.score)
    .slice(0, limit)
    .map((entry) => entry.row)
}
