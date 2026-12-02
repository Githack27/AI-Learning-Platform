import { and, eq, sql } from 'drizzle-orm'
import { randomUUID } from 'node:crypto'
import * as a from '../db/assistant-schema.js'
import { users } from '../db/schema.js'
import { seal, unseal } from './secrets.js'
import { fetchModels, providerById, providers } from './providers.js'
import { fail } from '../http/validation.js'
export async function getSettings(db, userId) {
  const [settings] = await db
    .select()
    .from(a.assistantSettings)
    .where(eq(a.assistantSettings.user_id, userId))
  const connections = await db
    .select()
    .from(a.assistantProviders)
    .where(eq(a.assistantProviders.user_id, userId))
  const selected = connections.find(
    (row) => row.provider === settings?.selected_provider,
  )
  return {
    version: settings?.revision || 0,
    provider: settings?.selected_provider || null,
    model: settings?.selected_model || null,
    customInstructions: settings?.custom_instructions || '',
    tavilyConfigured: !!settings?.tavily_cipher,
    includePrivateDocuments: settings?.include_private_documents || false,
    providers: providers.map(({ id, name, local }) => ({
      id,
      name,
      requiresKey: !local,
    })),
    connections: connections.map((row) => ({
      provider: row.provider,
      models: row.models,
      keyConfigured: !!row.key_cipher || providerById(row.provider)?.local,
      modelsFetchedAt: row.models_fetched_at,
    })),
    modelInfo:
      selected?.models.find((model) => model.id === settings?.selected_model) ||
      null,
  }
}
async function lockSettings(tx, userId) {
  await tx
    .select({ id: users.id })
    .from(users)
    .where(eq(users.id, userId))
    .for('update')
}
async function bump(tx, userId, changes = {}) {
  await tx
    .insert(a.assistantSettings)
    .values({ user_id: userId, ...changes })
    .onConflictDoUpdate({
      target: a.assistantSettings.user_id,
      set: {
        ...changes,
        revision: sql`${a.assistantSettings.revision}+1`,
        updated_at: new Date(),
      },
    })
}
export async function connectProvider(
  db,
  userId,
  providerId,
  key,
  fetcher = fetch,
) {
  const provider = providerById(providerId)
  if (!provider) fail('Choose a supported provider.', 400)
  const [old] = await db
    .select()
    .from(a.assistantProviders)
    .where(
      and(
        eq(a.assistantProviders.user_id, userId),
        eq(a.assistantProviders.provider, providerId),
      ),
    )
  const apiKey = provider.local
    ? null
    : key || unseal(old?.key_cipher, userId, 'provider:' + providerId)
  if (!provider.local && !apiKey)
    fail('Enter an API key to fetch your available models.', 400)
  const models = await fetchModels(providerId, apiKey, fetcher).catch(
    (error) => {
      error.safeToExpose = true
      throw error
    },
  )
  const cipher = apiKey ? seal(apiKey, userId, 'provider:' + providerId) : null
  await db.transaction(async (tx) => {
    await lockSettings(tx, userId)
    const [current] = await tx
      .select()
      .from(a.assistantProviders)
      .where(
        and(
          eq(a.assistantProviders.user_id, userId),
          eq(a.assistantProviders.provider, providerId),
        ),
      )
    if (current?.credential_revision !== old?.credential_revision)
      fail(
        'This provider connection changed while models were loading. Please retry.',
        409,
      )
    await tx
      .insert(a.assistantProviders)
      .values({
        user_id: userId,
        provider: providerId,
        key_cipher: cipher,
        models,
      })
      .onConflictDoUpdate({
        target: [a.assistantProviders.user_id, a.assistantProviders.provider],
        set: {
          key_cipher: cipher,
          models,
          credential_revision: randomUUID(),
          models_fetched_at: new Date(),
        },
      })
    const [settings] = await tx
      .select()
      .from(a.assistantSettings)
      .where(eq(a.assistantSettings.user_id, userId))
    await bump(
      tx,
      userId,
      settings?.selected_provider === providerId &&
        !models.some((model) => model.id === settings.selected_model)
        ? { selected_model: null }
        : {},
    )
  })
  return getSettings(db, userId)
}
export async function saveSettings(db, userId, body) {
  let tavilyCipher
  if (body.tavilyKey) tavilyCipher = seal(body.tavilyKey, userId, 'tavily')
  await db.transaction(async (tx) => {
    await lockSettings(tx, userId)
    const [old] = await tx
      .select()
      .from(a.assistantSettings)
      .where(eq(a.assistantSettings.user_id, userId))
    if (body.version !== undefined && body.version !== (old?.revision || 0))
      fail(
        'Settings changed in another tab. Reload Settings before saving.',
        409,
      )
    const selectedProvider =
      body.provider === undefined ? old?.selected_provider : body.provider
    const selectedModel =
      body.model === undefined ? old?.selected_model : body.model
    if (selectedModel) {
      const [connection] = await tx
        .select()
        .from(a.assistantProviders)
        .where(
          and(
            eq(a.assistantProviders.user_id, userId),
            eq(a.assistantProviders.provider, selectedProvider || ''),
          ),
        )
      if (!connection?.models.some((model) => model.id === selectedModel))
        fail('Choose a model returned by your connected provider.', 400)
    }
    await bump(tx, userId, {
      ...(body.provider !== undefined
        ? { selected_provider: body.provider }
        : {}),
      ...(body.model !== undefined ? { selected_model: body.model } : {}),
      ...(body.customInstructions !== undefined
        ? { custom_instructions: body.customInstructions }
        : {}),
      ...(body.includePrivateDocuments !== undefined
        ? { include_private_documents: body.includePrivateDocuments }
        : {}),
      ...(body.clearTavily
        ? { tavily_cipher: null }
        : tavilyCipher
          ? { tavily_cipher: tavilyCipher }
          : {}),
    })
  })
  return getSettings(db, userId)
}
export async function disconnectProvider(db, userId, providerId) {
  await db.transaction(async (tx) => {
    await lockSettings(tx, userId)
    await tx
      .delete(a.assistantProviders)
      .where(
        and(
          eq(a.assistantProviders.user_id, userId),
          eq(a.assistantProviders.provider, providerId),
        ),
      )
    const [settings] = await tx
      .select()
      .from(a.assistantSettings)
      .where(eq(a.assistantSettings.user_id, userId))
    await bump(
      tx,
      userId,
      settings?.selected_provider === providerId
        ? { selected_provider: null, selected_model: null }
        : {},
    )
  })
  return getSettings(db, userId)
}
export async function providerCredentials(db, userId) {
  const [settings] = await db
    .select()
    .from(a.assistantSettings)
    .where(eq(a.assistantSettings.user_id, userId))
  const [connection] = settings?.selected_provider
    ? await db
        .select()
        .from(a.assistantProviders)
        .where(
          and(
            eq(a.assistantProviders.user_id, userId),
            eq(a.assistantProviders.provider, settings.selected_provider),
          ),
        )
    : []
  const model = connection?.models.find(
    (model) => model.id === settings.selected_model,
  )
  if (!model)
    fail(
      'Choose your provider and model in Assistant settings before chatting.',
      409,
    )
  const provider = providerById(connection.provider)
  if (!provider) fail('Reconnect your provider in Assistant settings.', 409)
  return {
    userId,
    provider,
    model,
    key: unseal(connection.key_cipher, userId, 'provider:' + provider.id),
    revision: connection.credential_revision,
    instructions: settings.custom_instructions,
    settingsRevision: settings.revision,
    includePrivateDocuments: settings.include_private_documents,
  }
}
export async function tavilyConfig(db, userId) {
  const [settings] = userId
    ? await db
        .select({ cipher: a.assistantSettings.tavily_cipher })
        .from(a.assistantSettings)
        .where(eq(a.assistantSettings.user_id, userId))
    : []
  return {
    KNOWLEDGE_SEARCH_PROVIDER: 'tavily',
    TAVILY_API_KEY: unseal(settings?.cipher, userId, 'tavily') || '',
  }
}
