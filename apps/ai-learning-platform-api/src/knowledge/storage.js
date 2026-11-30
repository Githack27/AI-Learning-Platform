import {
  S3Client,
  HeadBucketCommand,
  CreateBucketCommand,
  PutObjectCommand,
  GetObjectCommand,
} from '@aws-sdk/client-s3'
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
  const bytes = await result.Body.transformToByteArray()
  if (bytes.byteLength > 20 * 1024 * 1024)
    throw new Error('Stored document is too large.')
  return Buffer.from(bytes)
}
