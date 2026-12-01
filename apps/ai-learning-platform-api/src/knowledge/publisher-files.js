import { Readable } from 'node:stream'
import { publisherReader } from './publishers.js'
import { validateDocumentBytes } from './safety.js'
import { pdfRange } from './pdf-response.js'

export async function openPublisherPdf(
  row,
  { fetcher, headers = {}, maxFallbackBytes = 64 * 1024 * 1024 } = {},
) {
  const read = publisherReader(row.source, fetcher, {
    maxRequests: 512,
    budgetMs: 900000,
  })
  const controller = new AbortController()
  const maxBytes = 64 * 1024 * 1024,
    piece = 512 * 1024
  const part = async (start, end, limit, ifRange) => {
    for (let attempt = 0; attempt < 3; attempt++) {
      try {
        return await read(row.file.source_url, {
          range: `bytes=${start}-${end}`,
          ifRange,
          maxBytes: limit,
          timeout: 20000,
          signal: controller.signal,
        })
      } catch (error) {
        if (attempt === 2 || controller.signal.aborted) throw error
      }
    }
  }
  const probe = await part(0, 511, maxFallbackBytes)
  validateDocumentBytes(probe.bytes, 'application/pdf')
  const etag = probe.etag,
    lastModified = probe.lastModified
  // Some small publishers ignore Range. Retain a strictly bounded fallback.
  if (!probe.contentRange) {
    const size = probe.bytes.length
    const range = pdfRange(headers, size, etag, lastModified)
    return {
      size,
      range,
      etag,
      url: probe.url,
      bytes: !headers.range ? probe.bytes : undefined,
      body: range
        ? Readable.from([probe.bytes.subarray(range.start, range.end + 1)], {
            objectMode: false,
          })
        : undefined,
    }
  }
  const received = /^bytes (\d+)-(\d+)\/(\d+)$/.exec(probe.contentRange)
  const size = Number(received?.[3])
  if (
    !received ||
    Number(received[1]) !== 0 ||
    Number(received[2]) + 1 !== probe.bytes.length ||
    !Number.isSafeInteger(size) ||
    size <= 0 ||
    size > maxBytes ||
    probe.bytes.length > size
  )
    throw new Error(
      size > maxBytes
        ? 'Document exceeds the 64 MiB processing limit.'
        : 'Source returned an invalid PDF range.',
    )
  const range = pdfRange(headers, size, etag, lastModified)
  if (!range) return { size, range }
  const snapshot = etag?.startsWith('W/') ? lastModified : etag || lastModified
  const body = Readable.from(
    (async function* () {
      try {
        for (let start = range.start; start <= range.end;) {
          const end = Math.min(range.end, start + piece - 1)
          const next = await part(start, end, piece, snapshot)
          if (
            next.url !== probe.url ||
            next.contentRange !== `bytes ${start}-${end}/${size}` ||
            next.bytes.length !== end - start + 1
          )
            throw new Error('Source returned an inconsistent PDF range.')
          yield next.bytes
          start = end + 1
        }
      } finally {
        controller.abort()
      }
    })(),
    { objectMode: false, highWaterMark: 64 * 1024 },
  )
  body.once('close', () => controller.abort())
  return { size, range, etag, body, url: probe.url }
}
