import {
  S3Client,
  HeadBucketCommand,
  CreateBucketCommand,
  PutObjectCommand,
  GetObjectCommand,
  HeadObjectCommand,
  ListObjectsV2Command,
} from '@aws-sdk/client-s3'
import { createHash } from 'node:crypto'
import { pdfRange } from './pdf-response.js'
let client
const bucket = () => process.env.KNOWLEDGE_S3_BUCKET || 'learning-knowledge'
function storage() {
  if (
    !process.env.KNOWLEDGE_S3_ACCESS_KEY ||
    !process.env.KNOWLEDGE_S3_SECRET_KEY
  )
    throw new Error('Document storage is not configured.')
  return (client ??= new S3Client({
    endpoint: process.env.KNOWLEDGE_S3_ENDPOINT || 'http://minio:9000',
    region: 'us-east-1',
    forcePathStyle: true,
    credentials: {
      accessKeyId: process.env.KNOWLEDGE_S3_ACCESS_KEY,
      secretAccessKey: process.env.KNOWLEDGE_S3_SECRET_KEY,
    },
    maxAttempts: 2,
  }))
}
let ready
async function ensureBucket() {
  ready ??= (async () => {
    try {
      await storage().send(new HeadBucketCommand({ Bucket: bucket() }))
    } catch (error) {
      if (error.$metadata?.httpStatusCode !== 404) throw error
      await storage().send(new CreateBucketCommand({ Bucket: bucket() }))
    }
  })().catch((error) => {
    ready = undefined
    throw error
  })
  await ready
}
export async function storeOriginal(key, bytes, mime) {
  await ensureBucket()
  await storage().send(
    new PutObjectCommand({
      Bucket: bucket(),
      Key: key,
      Body: bytes,
      ContentType: mime,
      IfNoneMatch: '*',
    }),
  )
}
export async function readOriginal(key) {
  const result = await storage().send(
    new GetObjectCommand({ Bucket: bucket(), Key: key }),
  )
  if (result.ContentLength > 64 * 1024 * 1024) {
    result.Body.destroy()
    throw new Error('Stored document is too large.')
  }
  const bytes = await result.Body.transformToByteArray()
  if (bytes.byteLength > 64 * 1024 * 1024)
    throw new Error('Stored document is too large.')
  return Buffer.from(bytes)
}
export async function recentReferenceOriginal(url) {
  const prefix = `references/${createHash('sha256').update(url).digest('hex')}/`
  try {
    const result = await storage().send(
      new ListObjectsV2Command({
        Bucket: bucket(),
        Prefix: prefix,
        MaxKeys: 16,
      }),
    )
    return (
      (result.Contents || [])
        .filter(
          (item) =>
            item.Size > 0 &&
            item.Size <= 64 * 1024 * 1024 &&
            item.LastModified?.getTime() > Date.now() - 86400000 &&
            /^[a-f0-9]{64}\.pdf$/.test(item.Key.slice(prefix.length)),
        )
        .sort((a, b) => b.LastModified - a.LastModified)[0] || null
    )
  } catch {
    return null
  }
}
export async function openOriginalPdf(key, headers = {}) {
  const head = await storage().send(
    new HeadObjectCommand({ Bucket: bucket(), Key: key }),
  )
  const size = head.ContentLength
  if (!Number.isSafeInteger(size) || size <= 0 || size > 100 * 1024 * 1024)
    throw new Error('Stored document is too large.')
  const range = pdfRange(
    headers,
    size,
    head.ETag,
    head.LastModified?.toUTCString(),
  )
  if (!range) return { size, range }
  const result = await storage().send(
    new GetObjectCommand({
      Bucket: bucket(),
      Key: key,
      IfMatch: head.ETag,
      ...(range.partial ? { Range: `bytes=${range.start}-${range.end}` } : {}),
    }),
  )
  return { size, range, etag: head.ETag, body: result.Body }
}
