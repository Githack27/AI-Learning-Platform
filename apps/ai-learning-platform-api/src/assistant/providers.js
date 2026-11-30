export const providers = [
  {
    id: 'openai',
    name: 'OpenAI',
    url: 'https://api.openai.com/v1/models',
    prefix: 'openai',
  },
  {
    id: 'anthropic',
    name: 'Anthropic',
    url: 'https://api.anthropic.com/v1/models',
    prefix: 'anthropic',
  },
  {
    id: 'gemini',
    name: 'Google Gemini',
    url: 'https://generativelanguage.googleapis.com/v1beta/models',
    prefix: 'gemini',
  },
  {
    id: 'openrouter',
    name: 'OpenRouter',
    url: 'https://openrouter.ai/api/v1/models/user',
    prefix: 'openrouter',
  },
  {
    id: 'groq',
    name: 'Groq',
    url: 'https://api.groq.com/openai/v1/models',
    prefix: 'groq',
  },
  {
    id: 'mistral',
    name: 'Mistral',
    url: 'https://api.mistral.ai/v1/models',
    prefix: 'mistral',
  },
  {
    id: 'deepseek',
    name: 'DeepSeek',
    url: 'https://api.deepseek.com/models',
    prefix: 'deepseek',
  },
  {
    id: 'nvidia',
    name: 'NVIDIA NIM',
    url: 'https://integrate.api.nvidia.com/v1/models',
    prefix: 'nvidia_nim',
  },
  { id: 'xai', name: 'xAI', url: 'https://api.x.ai/v1/models', prefix: 'xai' },
  {
    id: 'ollama',
    name: 'Ollama (local)',
    url: 'http://ollama:11434/api/tags',
    prefix: 'ollama_chat',
    local: true,
  },
]
export const providerById = (id) =>
  providers.find((provider) => provider.id === id)
export async function limitedJson(response, maxBytes = 4 * 1024 * 1024) {
  if (Number(response.headers?.get?.('content-length')) > maxBytes)
    throw new Error('Response too large.')
  if (!response.body?.getReader) return response.json() // Injectable test transport.
  const reader = response.body.getReader()
  const parts = []
  let size = 0
  try {
    while (true) {
      const { done, value } = await reader.read()
      if (done) break
      size += value.length
      if (size > maxBytes) throw new Error('Response too large.')
      parts.push(value)
    }
  } finally {
    await reader.cancel().catch(() => {})
  }
  return JSON.parse(Buffer.concat(parts).toString('utf8'))
}
const positive = (value) =>
  Number.isFinite(Number(value)) && Number(value) > 0 ? Number(value) : null
export async function fetchModels(providerId, apiKey, fetcher = fetch) {
  const provider = providerById(providerId)
  if (!provider)
    throw Object.assign(new Error('Choose a supported AI provider.'), {
      statusCode: 400,
    })
  const headers = provider.local
    ? {}
    : providerId === 'anthropic'
      ? { 'x-api-key': apiKey, 'anthropic-version': '2023-06-01' }
      : providerId === 'gemini'
        ? { 'x-goog-api-key': apiKey }
        : { Authorization: `Bearer ${apiKey}` }
  const models = []
  let next = null
  try {
    for (let page = 0; page < 5; page++) {
      const url = new URL(provider.url)
      if (next)
        url.searchParams.set(
          providerId === 'anthropic' ? 'after_id' : 'pageToken',
          next,
        )
      if (providerId === 'anthropic') url.searchParams.set('limit', '100')
      if (providerId === 'gemini') url.searchParams.set('pageSize', '100')
      const response = await fetcher(url.href, {
        headers,
        redirect: 'error',
        signal: AbortSignal.timeout(15000),
      })
      if (!response.ok)
        throw Object.assign(
          new Error(
            [401, 403].includes(response.status)
              ? 'The provider rejected this API key. Check the key and account permissions.'
              : response.status === 429
                ? 'The provider is rate limited. Please try again later.'
                : 'The provider model list is unavailable. Try again shortly.',
          ),
          { statusCode: [401, 403].includes(response.status) ? 400 : 502 },
        )
      const data = await limitedJson(response)
      for (const row of data.data || data.models || []) {
        const id = String(row.id || row.name || '').replace(/^models\//, '')
        if (!id || id.length > 200 || !row) continue
        if (
          row.active === false ||
          row.lifecycle === 'retired' ||
          row.deprecated === true
        )
          continue
        if (
          providerId === 'gemini' &&
          !row.supportedGenerationMethods?.includes('generateContent')
        )
          continue
        if (row.capabilities?.completion_chat === false) continue
        if (
          row.architecture?.output_modalities &&
          !row.architecture.output_modalities.includes('text')
        )
          continue
        if (
          /(?:embedding|embed-|whisper|tts-|dall-e|image|video|voice|ocr|transcri|rerank|moderation|realtime|audio|sora)/i.test(
            id,
          )
        )
          continue
        if (
          providerId === 'openai' &&
          !/^(?:gpt-|chatgpt-|o[1-9]|ft:)/.test(id)
        )
          continue
        models.push({
          id,
          name: String(
            row.display_name || row.displayName || row.name || id,
          ).replace(/^models\//, ''),
          contextWindow: positive(
            row.context_window ||
              row.context_length ||
              row.max_context_length ||
              row.max_input_tokens ||
              row.inputTokenLimit,
          ),
          outputLimit: positive(
            row.max_completion_tokens || row.max_tokens || row.outputTokenLimit,
          ),
        })
      }
      next =
        providerId === 'anthropic' && data.has_more
          ? data.last_id
          : data.nextPageToken
      if (!next) break
    }
  } catch (error) {
    if (error.statusCode) throw error
    throw Object.assign(
      new Error(
        'Could not connect to the provider. Check availability and try again.',
      ),
      { statusCode: 502 },
    )
  }
  const unique = [...new Map(models.map((model) => [model.id, model])).values()]
    .slice(0, 500)
    .sort((a, b) => a.name.localeCompare(b.name))
  if (!unique.length)
    throw Object.assign(
      new Error('This key did not return any text-chat models.'),
      { statusCode: 400 },
    )
  return unique
}
