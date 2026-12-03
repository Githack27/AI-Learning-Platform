import { sql } from 'drizzle-orm'
import { runSkill } from '../assistant/skills.js'
import { providerCredentials } from '../assistant/settings.js'

function localCredentials(userId) {
  return {
    userId,
    provider: { prefix: 'ollama_chat' },
    model: {
      id: (process.env.CODING_LOCAL_MODEL || 'llama3.2:3b').replace(
        /^ollama(?:_chat)?\//,
        '',
      ),
      contextWindow: Number(process.env.OLLAMA_CONTEXT_LENGTH) || 4096,
    },
    key: 'local-ollama',
  }
}

export async function runCodingSkill(db, userId, name, options) {
  const local = localCredentials(userId)
  const [settings] = await db.execute(
    sql`SELECT selected_model FROM assistant_settings WHERE user_id=${userId}`,
  )
  if (settings?.selected_model) {
    try {
      const credentials = await providerCredentials(db, userId)
      const timeout = AbortSignal.timeout(
        name === 'coding_hint' ? 35000 : 65000,
      )
      const signal = options.signal
        ? AbortSignal.any([options.signal, timeout])
        : timeout
      return await runSkill(name, { ...options, credentials, signal })
    } catch (error) {
      if (options.signal?.aborted) throw error
      // A provider outage or an invalid structured response can be retried locally.
    }
  }
  return runSkill(name, { ...options, credentials: local })
}
