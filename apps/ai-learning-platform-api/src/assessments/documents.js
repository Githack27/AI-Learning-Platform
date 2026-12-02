import { createCipheriv, createDecipheriv, randomBytes } from 'node:crypto'
import { fail } from '../http/validation.js'
export const MAX_PDF_BYTES = 25 * 1024 * 1024
export function validatePdf(bytes) {
  if (!bytes.length || bytes.length > MAX_PDF_BYTES)
    fail('Upload a PDF up to 25 MB.', 413)
  if (
    !bytes.subarray(0, 5).equals(Buffer.from('%PDF-')) ||
    !bytes.subarray(-2048).includes(Buffer.from('%%EOF'))
  )
    fail('Invalid PDF document.', 400)
}
function key() {
  if (!/^[a-f0-9]{64}$/i.test(process.env.AI_CREDENTIALS_KEY || ''))
    throw Error('Secure file storage is not configured.')
  return Buffer.from(process.env.AI_CREDENTIALS_KEY, 'hex')
}
export function encryptPdf(bytes, userId, submissionId) {
  const iv = randomBytes(12),
    cipher = createCipheriv('aes-256-gcm', key(), iv)
  cipher.setAAD(Buffer.from(`assessment:${userId}:${submissionId}`))
  const encrypted = Buffer.concat([cipher.update(bytes), cipher.final()])
  return Buffer.concat([iv, cipher.getAuthTag(), encrypted])
}
export function decryptPdf(bytes, userId, submissionId) {
  const cipher = createDecipheriv('aes-256-gcm', key(), bytes.subarray(0, 12))
  cipher.setAAD(Buffer.from(`assessment:${userId}:${submissionId}`))
  cipher.setAuthTag(bytes.subarray(12, 28))
  return Buffer.concat([cipher.update(bytes.subarray(28)), cipher.final()])
}
export async function pythonDocument(
  operation,
  bytes,
  { fetcher = fetch, signal } = {},
) {
  const token = process.env.KNOWLEDGE_INTERNAL_TOKEN
  if (!token) fail('Document processor is not configured.', 503)
  const response = await fetcher(
    (process.env.PYTHON_SERVICE_URL || 'http://python:8000').replace(
      /\/$/,
      '',
    ) +
      '/internal/assessments/' +
      operation,
    {
      method: 'POST',
      signal: signal
        ? AbortSignal.any([signal, AbortSignal.timeout(240000)])
        : AbortSignal.timeout(240000),
      headers: {
        Authorization: 'Bearer ' + token,
        'Content-Type':
          operation === 'paper' ? 'application/json' : 'application/pdf',
      },
      body: bytes,
    },
  )
  if (!response.ok)
    fail(
      response.status === 422
        ? 'The PDF could not be read safely. Use a clear, unencrypted scan of at most 20 pages.'
        : 'Document processing is temporarily unavailable.',
      response.status === 422 ? 422 : 503,
    )
  if (operation === 'paper') {
    const bytes = Buffer.from(await response.arrayBuffer())
    if (
      bytes.length > 2 * 1024 * 1024 ||
      !bytes.subarray(0, 5).equals(Buffer.from('%PDF-'))
    )
      throw Error('Invalid question paper response.')
    return bytes
  }
  const { limitedJson } = await import('../assistant/providers.js')
  const result = await limitedJson(response, 14 * 1024 * 1024)
  if (
    !Array.isArray(result.pages) ||
    result.pages.length < 1 ||
    result.pages.length > 20 ||
    result.pages.some(
      (p, i) =>
        p.page !== i + 1 ||
        typeof p.text !== 'string' ||
        p.text.length > 12000 ||
        !Number.isFinite(p.confidence) ||
        p.confidence < 0 ||
        p.confidence > 100 ||
        typeof p.image !== 'string' ||
        p.image.length > 670000 ||
        !/^[a-zA-Z0-9+/]+={0,2}$/.test(p.image),
    )
  )
    throw Error('Invalid OCR response.')
  return result
}
