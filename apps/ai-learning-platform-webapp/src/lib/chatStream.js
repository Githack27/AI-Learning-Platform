// POST keeps the existing session/CSRF checks and idempotent request IDs.
export async function streamChat({ body, signal, onDelta }) {
  const response = await fetch('/api/assistant/chat', {
    method: 'POST',
    credentials: 'same-origin',
    signal,
    headers: {
      'Content-Type': 'application/json',
      'X-CSRF-Protection': '1',
      Accept: 'text/event-stream',
    },
    body: JSON.stringify(body),
  })
  if (!response.headers.get('content-type')?.includes('text/event-stream')) {
    const data = await response.json().catch(() => ({}))
    if (!response.ok || !data.message?.content) {
      throw Object.assign(
        new Error(data.message || 'Unable to connect. Please try again.'),
        { status: response.status, fields: data.fields || {} },
      )
    }
    // Replaying a completed request returns its persisted JSON without another call.
    return data
  }
  if (!response.ok || !response.body)
    throw new Error('Unable to start the response. Please retry.')
  const reader = response.body.getReader(),
    decoder = new TextDecoder()
  let buffer = '',
    bytes = 0,
    textLength = 0
  try {
    while (true) {
      const { value, done } = await reader.read()
      bytes += value?.byteLength || 0
      if (bytes > 1024 * 1024) throw new Error('The response is too large.')
      buffer += done
        ? decoder.decode()
        : decoder.decode(value, { stream: true })
      let boundary
      while ((boundary = /\r\n\r\n|\n\n|\r\r/.exec(buffer))) {
        const frame = buffer.slice(0, boundary.index)
        buffer = buffer.slice(boundary.index + boundary[0].length)
        const lines = frame.split(/\r\n|\n|\r/)
        const event = lines
          .find((line) => line.startsWith('event:'))
          ?.slice(6)
          .trim()
        const raw = lines
          .filter((line) => line.startsWith('data:'))
          .map((line) => line.slice(5).replace(/^ /, ''))
          .join('\n')
        if (!raw) continue
        const data = JSON.parse(raw)
        if (event === 'error')
          throw Object.assign(
            new Error(data.message || 'The response was interrupted.'),
            {
              fields: data.fields || {},
            },
          )
        if (event === 'completed' && typeof data.message?.content === 'string')
          return data
        if (event === 'delta' && typeof data.text === 'string') {
          textLength += data.text.length
          if (textLength > 64000) throw new Error('The response is too large.')
          onDelta(data.text)
        }
      }
      if (buffer.length > 512 * 1024)
        throw new Error('The response is too large.')
      if (done) break
    }
    throw new Error('The response was interrupted. Please retry your message.')
  } finally {
    await reader.cancel().catch(() => {})
    reader.releaseLock()
  }
}
