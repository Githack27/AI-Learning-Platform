export function pdfRange(headers, size, etag, lastModified) {
  let range = headers?.range
  if (
    headers?.ifRange &&
    headers.ifRange !== etag &&
    headers.ifRange !== lastModified
  )
    range = undefined
  if (!range) return { start: 0, end: size - 1, partial: false }
  const match = /^bytes=(\d*)-(\d*)$/.exec(range)
  if (!match || !(match[1] || match[2])) return null
  const start = match[1]
    ? Number(match[1])
    : Math.max(0, size - Number(match[2]))
  const end =
    match[1] && match[2] ? Math.min(Number(match[2]), size - 1) : size - 1
  return Number.isSafeInteger(start) &&
    Number.isSafeInteger(end) &&
    start >= 0 &&
    start < size &&
    end >= start
    ? { start, end, partial: true }
    : null
}

export function sendPdfStream(reply, file, filename = 'learning-resource.pdf') {
  reply
    .type('application/pdf')
    .header(
      'Content-Disposition',
      `inline; filename="${filename.replace(/[^a-zA-Z0-9._-]/g, '_').slice(0, 180)}"`,
    )
    .header('Cache-Control', 'private, no-store')
    .header('X-Content-Type-Options', 'nosniff')
    .header('Accept-Ranges', 'bytes')
  if (!file.range)
    return reply
      .code(416)
      .header('Content-Range', `bytes */${file.size}`)
      .send()
  if (file.etag) reply.header('ETag', file.etag)
  const { start, end, partial } = file.range
  if (partial)
    reply
      .code(206)
      .header('Content-Range', `bytes ${start}-${end}/${file.size}`)
  return reply.header('Content-Length', end - start + 1).send(file.body)
}
