const streamError = () =>
  Object.assign(
    new Error('The model response was interrupted. Please retry your message.'),
    { statusCode: 502, safeToExpose: true },
  )

// Read SSE frames incrementally; network chunks need not align with UTF-8 or events.
async function* events(body) {
  if (!body) throw streamError()
  const reader = body.getReader(),
    decoder = new TextDecoder()
  let buffer = '',
    bytes = 0
  try {
    while (true) {
      const { value, done } = await reader.read()
      bytes += value?.byteLength || 0
      if (bytes > 2 * 1024 * 1024) throw streamError()
      buffer += done
        ? decoder.decode()
        : decoder.decode(value, { stream: true })
      let boundary
      while ((boundary = /\r\n\r\n|\n\n|\r\r/.exec(buffer))) {
        const frame = buffer.slice(0, boundary.index)
        buffer = buffer.slice(boundary.index + boundary[0].length)
        const data = frame
          .split(/\r\n|\n|\r/)
          .filter((line) => line.startsWith('data:'))
          .map((line) => line.slice(5).replace(/^ /, ''))
          .join('\n')
        if (data) yield data
      }
      if (buffer.length > 256 * 1024) throw streamError()
      if (done) break
    }
  } finally {
    await reader.cancel().catch(() => {})
    reader.releaseLock()
  }
}

export async function streamingCompletion(response, credentials, onDelta) {
  if (!response.headers.get('content-type')?.includes('text/event-stream')) {
    await response.body?.cancel()
    throw streamError()
  }
  let text = '',
    model = credentials.model.id,
    usage = null,
    finished = false,
    finishReason = null
  try {
    for await (const frame of events(response.body)) {
      if (frame === '[DONE]') {
        finished = true
        break
      }
      const data = JSON.parse(frame)
      if (data.error || ['error', 'response.failed'].includes(data.type))
        throw streamError()
      if (data.type === 'response.completed') {
        if (data.response?.status !== 'completed') throw streamError()
        usage = data.response.usage || usage
        model = data.response.model || model
        finished = true
        finishReason = 'stop'
        break
      }
      // A length-limited response still contains useful text and valid usage.
      if (data.type === 'response.incomplete') {
        if (data.response?.incomplete_details?.reason !== 'max_output_tokens')
          throw streamError()
        usage = data.response.usage || usage
        model = data.response.model || model
        finished = true
        finishReason = 'length'
        break
      }
      if (typeof data.model === 'string') model = data.model
      if (data.usage) usage = data.usage
      const reason = data.choices?.find(
        (choice) => choice.index === 0,
      )?.finish_reason
      if (reason) finishReason = reason
      const chatDelta = data.choices?.find(
        (choice) => choice.index === 0,
      )?.delta
      const delta = credentials.memory
        ? ['response.output_text.delta', 'response.refusal.delta'].includes(
            data.type,
          )
          ? data.delta
          : null
        : chatDelta?.content || chatDelta?.refusal
      // Never forward reasoning, tool arguments, provider errors or credentials.
      if (typeof delta === 'string' && delta) {
        if (text.length + delta.length > 64000) throw streamError()
        text += delta
        await onDelta(delta)
      }
    }
    if (!finished || !['stop', 'length'].includes(finishReason))
      throw streamError()
    if (!text.trim())
      throw Object.assign(
        new Error(
          'The model returned no text response. Try another text-chat model.',
        ),
        { statusCode: 502, safeToExpose: true },
      )
  } catch (error) {
    if (error.safeToExpose) throw error
    throw streamError()
  }
  // Headers arrive before inference has finished; streaming header costs can be 0.
  const cost = usage?.cost ?? usage?.response_cost
  return {
    text,
    model,
    usage,
    finishReason,
    cost: Number.isFinite(cost) && cost >= 0 ? cost : null,
  }
}
