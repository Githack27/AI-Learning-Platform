import { limitedJson } from './providers.js'
import { streamingCompletion } from './gateway-stream.js'
export const gatewayModel = (credentials) =>
  `${credentials.provider.prefix}/${credentials.model.id}`
export async function completion(
  credentials,
  messages,
  { fetcher = fetch, maxTokens = 2048, signal, onDelta } = {},
) {
  const base = process.env.LITELLM_BASE_URL || 'http://litellm:4000/v1'
  let response
  try {
    response = await fetcher(
      base.replace(/\/$/, '') +
        (credentials.memory ? '/responses' : '/chat/completions'),
      {
        method: 'POST',
        signal: signal
          ? AbortSignal.any([signal, AbortSignal.timeout(90000)])
          : AbortSignal.timeout(90000),
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${process.env.LITELLM_API_KEY}`,
          ...(onDelta
            ? { 'x-litellm-include-cost-in-streaming-usage': 'true' }
            : {}),
        },
        body: JSON.stringify({
          model: gatewayModel(credentials),
          api_key: credentials.key || 'local-ollama',
          user: credentials.userId,
          ...(credentials.memory
            ? {
                input: [...credentials.memory, ...messages],
                max_output_tokens: maxTokens,
              }
            : {
                messages,
                max_completion_tokens: Math.min(
                  maxTokens,
                  credentials.model.outputLimit || maxTokens,
                ),
              }),
          stream: !!onDelta,
          ...(onDelta && !credentials.memory
            ? { stream_options: { include_usage: true } }
            : {}),
          store: false,
          caching: false,
          metadata: { tags: ['learning-assistant'] },
        }),
      },
    )
  } catch {
    throw Object.assign(
      new Error('The AI gateway did not respond. Please retry shortly.'),
      { statusCode: 502, safeToExpose: true },
    )
  }
  if (response.status === 400) {
    try {
      const error = await limitedJson(response, 100000)
      if (
        /context.{0,30}(length|window|limit)|maximum.{0,15}token/i.test(
          JSON.stringify(error.error || {}),
        )
      )
        throw Object.assign(
          new Error(
            'Context limit reached. Compact this conversation to continue.',
          ),
          { statusCode: 409, fields: { contextLimit: true } },
        )
    } catch (error) {
      if (error.statusCode === 409) throw error
    }
  }
  if (!response.ok)
    throw Object.assign(
      new Error(
        [401, 403].includes(response.status)
          ? 'The provider rejected your saved credentials. Reconnect it in Settings.'
          : response.status === 429
            ? 'Your provider is rate limited or out of quota. Check your account and try again.'
            : response.status === 400
              ? 'This model could not accept the request. Try another available text-chat model or start a shorter conversation.'
              : 'The selected model is unavailable. Please try another model.',
      ),
      { statusCode: response.status === 429 ? 429 : 502, safeToExpose: true },
    )
  if (onDelta) return streamingCompletion(response, credentials, onDelta)
  let data
  try {
    data = await limitedJson(response, 2 * 1024 * 1024)
  } catch {
    throw Object.assign(
      new Error(
        'The provider returned an invalid or oversized response. Please try another model.',
      ),
      { statusCode: 502, safeToExpose: true },
    )
  }
  const text = credentials.memory
    ? data.output
        ?.flatMap((item) => item.content || [])
        .filter((item) => item.type === 'output_text')
        .map((item) => item.text)
        .join('\n')
    : data.choices?.[0]?.message?.content
  if (typeof text !== 'string' || !text.trim())
    throw Object.assign(
      new Error(
        'The model returned no text response. Try another text-chat model.',
      ),
      { statusCode: 502, safeToExpose: true },
    )
  return {
    text: text.slice(0, 64000),
    model: typeof data.model === 'string' ? data.model : credentials.model.id,
    usage: data.usage || null,
    cost:
      response.headers.get('x-litellm-response-cost') === null
        ? null
        : Number(response.headers.get('x-litellm-response-cost')),
  }
}
export async function countTokens(model, messages, fetcher = fetch, signal) {
  try {
    const response = await fetcher(
      (process.env.LITELLM_BASE_URL || 'http://litellm:4000/v1').replace(
        /\/v1\/?$/,
        '',
      ) + '/utils/token_counter',
      {
        method: 'POST',
        signal: signal
          ? AbortSignal.any([signal, AbortSignal.timeout(5000)])
          : AbortSignal.timeout(5000),
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${process.env.LITELLM_API_KEY}`,
        },
        body: JSON.stringify({ model, messages }),
      },
    )
    if (response.ok) {
      const data = await limitedJson(response, 100000)
      if (Number.isInteger(data.total_tokens) && data.total_tokens > 0)
        return data.total_tokens
    }
  } catch {}
  return messages.reduce(
    (sum, message) =>
      sum + Math.ceil(Buffer.byteLength(message.content, 'utf8') / 3) + 8,
    3,
  )
}
