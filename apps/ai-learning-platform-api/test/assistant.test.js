import { test } from 'node:test'
import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { fileURLToPath } from 'node:url'
import { eq } from 'drizzle-orm'
import { migrate } from 'drizzle-orm/postgres-js/migrator'
import { seal, unseal } from '../src/assistant/secrets.js'
import { assistantCache } from '../src/assistant/cache.js'
import { fetchModels } from '../src/assistant/providers.js'
import { usageFor } from '../src/assistant/routes.js'
import {
  summarizeDocument,
  summaryBatches,
} from '../src/assistant/summaries.js'
import { retrieveContext } from '../src/assistant/retrieval.js'
import { connectDatabase } from '../src/db/client.js'
import { seedDatabase } from '../src/db/seed.js'
import { buildApp } from '../src/app.js'
import { newToken, tokenHash, sessionCookie } from '../src/auth/security.js'
import * as t from '../src/db/schema.js'
import * as k from '../src/db/knowledge-schema.js'
import * as a from '../src/db/assistant-schema.js'
import {
  learningEpisodes,
  conversationMemoryJobs,
} from '../src/db/memory-schema.js'
import Redis from 'ioredis'
import { gatewaySpend } from '../src/assistant/telemetry.js'
process.env.AI_CREDENTIALS_KEY = 'a1'.repeat(32)
const json = (data) =>
  new Response(JSON.stringify(data), {
    headers: { 'content-type': 'application/json' },
  })
test('spend uses only the gateway ledger filtered to the current user and hides incomplete or unscoped data', async () => {
  const totals = await gatewaySpend('alice', async (url) => {
    assert.equal(new URL(url).searchParams.get('end_user'), 'alice')
    return json({
      data: [
        {
          end_user: 'alice',
          startTime: new Date().toISOString(),
          spend: 0.0123,
        },
      ],
    })
  })
  assert.equal(totals.available, true)
  assert.equal(totals.periods[0].spend, 0.0123)
  assert.equal(totals.periods[0].limit, null)
  const unsafe = await gatewaySpend('alice', async () =>
    json({
      data: [
        { end_user: 'bob', startTime: new Date().toISOString(), spend: 500 },
      ],
    }),
  )
  assert.equal(unsafe.available, false)
  assert.equal(unsafe.periods[0].spend, null)
})
test('credential encryption binds ciphertext to its user and purpose and uses random nonces', () => {
  const cipher = seal('secret-api-key', 'alice', 'openai')
  assert.equal(unseal(cipher, 'alice', 'openai'), 'secret-api-key')
  assert.notEqual(cipher, seal('secret-api-key', 'alice', 'openai'))
  assert.ok(!cipher.includes('secret-api-key'))
  for (const [value, user, purpose] of [
    [cipher, 'bob', 'openai'],
    [cipher, 'alice', 'tavily'],
    [cipher.slice(0, -4) + 'xxxx', 'alice', 'openai'],
  ])
    assert.throws(() => unseal(value, user, purpose), /could not be read/)
})
test('Redis caches expire, encrypt private content and fail open without an unbounded fallback', async () => {
  const values = new Map()
  let expires
  const redis = {
    get: async (key) => values.get(key),
    eval: async (_script, _count, _index, key, value, ttl) => {
      expires = ['EX', ttl]
      values.set(key, value)
    },
  }
  const cache = assistantCache(redis)
  await cache.put('history:alice', [{ text: 'private question' }], 60, {
    userId: 'alice',
  })
  assert.deepEqual(expires, ['EX', 60])
  assert.ok(![...values.values()][0].includes('private question'))
  assert.deepEqual(await cache.get('history:alice', { userId: 'alice' }), [
    { text: 'private question' },
  ])
  assert.equal(await cache.get('history:alice', { userId: 'bob' }), null)
  await cache.put('large', 'x'.repeat(300000))
  assert.equal(values.size, 1)
  assert.equal(
    await assistantCache({
      get: async () => {
        throw Error('offline')
      },
    }).get('x'),
    null,
  )
})
test('the shared Redis cache has a fixed key budget without evicting queue data', async () => {
  assert.ok(process.env.REDIS_URL)
  const redis = new Redis(process.env.REDIS_URL, {
    db: 14,
    maxRetriesPerRequest: 1,
  })
  const namespace = 'assistant-test:' + randomUUID() + ':'
  const cache = assistantCache(redis, { namespace, maxKeys: 2 })
  try {
    await redis.set(namespace + 'queue-marker', 'keep')
    await cache.put('first', { value: 1 }, 60)
    await cache.put('second', { value: 2 }, 60)
    // Explicitly separate scores so the eviction order is deterministic.
    await redis.zadd(namespace + 'cache:index', 1, namespace + 'first')
    await cache.put('third', { value: 3 }, 60)
    assert.equal(await cache.get('first'), null)
    assert.deepEqual(await cache.get('third'), { value: 3 })
    assert.equal(await redis.zcard(namespace + 'cache:index'), 2)
    assert.equal(await redis.get(namespace + 'queue-marker'), 'keep')
  } finally {
    const keys = await redis.zrange(namespace + 'cache:index', 0, -1)
    await redis.del(
      ...keys,
      namespace + 'cache:index',
      namespace + 'queue-marker',
    )
    redis.disconnect()
  }
})
test('model discovery uses fixed endpoints, key-specific authorization and text-model metadata', async () => {
  const seen = []
  const models = await fetchModels(
    'gemini',
    'test-key',
    async (url, options) => {
      seen.push([url, options])
      return json({
        models: [
          {
            name: 'models/gemini-example',
            displayName: 'Gemini example',
            inputTokenLimit: 32000,
            outputTokenLimit: 4096,
            supportedGenerationMethods: ['generateContent'],
          },
          {
            name: 'models/embedding',
            supportedGenerationMethods: ['embedContent'],
          },
        ],
      })
    },
  )
  assert.equal(seen[0][1].headers['x-goog-api-key'], 'test-key')
  assert.ok(!seen[0][0].includes('test-key'))
  assert.equal(seen[0][1].redirect, 'error')
  assert.deepEqual(models, [
    {
      id: 'gemini-example',
      name: 'Gemini example',
      contextWindow: 32000,
      outputLimit: 4096,
    },
  ])
  await assert.rejects(
    fetchModels(
      'openai',
      'secret',
      async () => new Response('secret echoed by upstream', { status: 401 }),
    ),
    (error) => !error.message.includes('secret') && error.statusCode === 400,
  )
  await assert.rejects(fetchModels('https://evil.test', 'key'), /supported/)
})
test('usage distinguishes provider measurements from estimates and preserves unknown context limits', () => {
  assert.deepEqual(
    usageFor(
      { prompt_tokens: 100, completion_tokens: 20, total_tokens: 120 },
      200,
      'hello',
      null,
    ),
    {
      inputTokens: 100,
      outputTokens: 20,
      totalTokens: 120,
      contextWindow: null,
      source: 'litellm',
    },
  )
  assert.equal(usageFor(null, 200, 'hello', null).source, 'unavailable')
})
test('summary batching preserves multilingual text and includes the final extracted page within bounded byte budgets', () => {
  const text = '\u0ba4\u0bae\u0bbf\u0bb4\u0bcd '.repeat(1000)
  const batches = summaryBatches(
    [
      { page: 1, text },
      { page: 99, text: 'The final page matters.' },
    ],
    1000,
  )
  assert.ok(batches.every((batch) => Buffer.byteLength(batch) <= 1000))
  assert.equal(
    batches.join(''),
    `\n[Page 1]\n${text}\n[Page 99]\nThe final page matters.`,
  )
})
test('assistant settings, chat, RAG, history and summaries isolate users and never return credentials', async () => {
  const url = process.env.TEST_DATABASE_URL
  assert.ok(url && new URL(url).pathname.endsWith('_test'))
  const { db, client } = connectDatabase(url)
  try {
    await migrate(db, {
      migrationsFolder: fileURLToPath(new URL('../drizzle', import.meta.url)),
    })
    await seedDatabase(db)
    const rollback = new Error('rollback fixture')
    await assert.rejects(
      db.transaction(async (tx) => {
        const [type] = await tx
          .select()
          .from(t.learnerTypes)
          .where(eq(t.learnerTypes.code, 'INDEPENDENT'))
        const people = []
        for (const label of ['alice', 'bob']) {
          const name = label + randomUUID().replaceAll('-', '')
          const [user] = await tx
            .insert(t.users)
            .values({
              first_name: label,
              username: name,
              email: name + '@example.test',
              password_hash: 'test-only',
            })
            .returning()
          const [profile] = await tx
            .insert(t.learnerProfiles)
            .values({ user_id: user.id, learner_type_id: type.id })
            .returning()
          const token = newToken()
          await tx.insert(t.sessions).values({
            user_id: user.id,
            token_hash: tokenHash(token),
            expires_at: new Date(Date.now() + 86400000),
          })
          people.push({
            user,
            profile,
            headers: {
              cookie: `${sessionCookie}=${token}`,
              'x-csrf-protection': '1',
            },
          })
        }
        const [alice, bob] = people,
          calls = []
        let rejectCompletion = false
        const fetcher = async (url, options) => {
          if (url.endsWith('/responses/compact'))
            return json({
              output: [
                {
                  type: 'compaction',
                  encrypted_content: 'opaque-gateway-memory',
                },
              ],
              usage: { input_tokens: 500, output_tokens: 30 },
            })
          if (url.endsWith('/responses')) {
            const body = JSON.parse(options.body)
            assert.ok(
              body.input.some(
                (item) => item.encrypted_content === 'opaque-gateway-memory',
              ),
            )
            return json({
              model: 'gpt-example-actual',
              status: 'completed',
              output: [
                {
                  type: 'message',
                  content: [
                    {
                      type: 'output_text',
                      text: 'Continuing with compacted concepts.',
                    },
                  ],
                },
              ],
              usage: { input_tokens: 80, output_tokens: 10, total_tokens: 90 },
            })
          }
          const body = options.body ? JSON.parse(options.body) : null
          if (url === 'https://api.openai.com/v1/models')
            return json({
              data: [
                { id: 'gpt-example' },
                { id: 'gpt-second' },
                { id: 'text-embedding-3-small' },
              ],
            })
          if (url.endsWith('/utils/token_counter'))
            return json({ total_tokens: 500 })
          if (url.endsWith('/chat/completions')) {
            calls.push(body)
            if (rejectCompletion)
              return new Response('secret-upstream', { status: 429 })
            return json({
              model: body.model.split('/').at(-1) + '-actual',
              choices: [
                {
                  finish_reason: 'stop',
                  message: {
                    content: 'A quasar is a luminous galactic core. [1]',
                  },
                },
              ],
              usage: {
                prompt_tokens: 500,
                completion_tokens: 20,
                total_tokens: 520,
              },
            })
          }
          throw Error('Unexpected external request')
        }
        const app = buildApp({ db: tx, assistantFetcher: fetcher })
        const request = (person, method, path, body) =>
          app.inject({
            method,
            url: '/api/assistant' + path,
            headers: person.headers,
            ...(body !== undefined ? { payload: body } : {}),
          })
        try {
          assert.equal(
            (await app.inject('/api/assistant/settings')).statusCode,
            401,
          )
          const connected = await request(
            alice,
            'PUT',
            '/settings/providers/openai',
            { key: 'alice-secret' },
          )
          assert.equal(connected.statusCode, 200, connected.body)
          assert.ok(!connected.body.includes('alice-secret'))
          assert.equal(connected.json().connections[0].models.length, 2)
          const selected = await request(alice, 'PUT', '/settings', {
            provider: 'openai',
            model: 'gpt-example',
            customInstructions: 'Use simple examples.',
            tavilyKey: 'tavily-secret',
          })
          assert.equal(selected.statusCode, 200, selected.body)
          assert.equal(selected.json().tavilyConfigured, true)
          assert.ok(!selected.body.includes('tavily-secret'))
          const [stored] = await tx
            .select()
            .from(a.assistantProviders)
            .where(eq(a.assistantProviders.user_id, alice.user.id))
          assert.ok(stored.key_cipher.startsWith('v1.'))
          assert.equal(
            (await request(bob, 'GET', '/settings')).json().connections.length,
            0,
          )
          assert.equal(
            (
              await request(alice, 'PATCH', '/model', {
                provider: 'openai',
                model: 'invented',
              })
            ).statusCode,
            400,
          )
          assert.equal(
            (
              await request(alice, 'PUT', '/settings', {
                version: 0,
                customInstructions: 'stale',
              })
            ).statusCode,
            409,
          )
          const documents = []
          for (const person of [alice, bob]) {
            const [document] = await tx
              .insert(k.sourceDocuments)
              .values({
                title: person.user.first_name + ' textbook',
                document_type: 'TEXTBOOK',
                mime_type: 'text/plain',
                visibility: 'PRIVATE',
                owner_learner_profile_id: person.profile.id,
                status: 'DRAFT',
                checksum: randomUUID(),
                extraction: {
                  sections: [
                    {
                      page: 1,
                      text:
                        'Quasar: ' + person.user.first_name + ' private source',
                    },
                    { page: 99, text: 'LAST PAGE unique concept' },
                  ],
                },
              })
              .returning()
            await tx.insert(k.knowledgeChunks).values({
              document_id: document.id,
              chunk_content:
                'Quasar: ' + person.user.first_name + ' private source',
              chunk_index: 0,
              page_number: 1,
            })
            documents.push(document)
          }
          const cache = assistantCache()
          assert.equal(
            (
              await retrieveContext(
                tx,
                alice.profile.id,
                alice.user.id,
                'quasar',
                { cache },
              )
            ).passages.length,
            0,
          )
          const privateContext = await retrieveContext(
            tx,
            alice.profile.id,
            alice.user.id,
            'Explain quasar',
            { cache, includePrivate: true },
          )
          assert.equal(privateContext.passages.length, 1)
          assert.ok(privateContext.passages[0].text.includes('alice'))
          await request(alice, 'PUT', '/settings', {
            includePrivateDocuments: true,
          })
          const payload = { requestId: randomUUID(), message: 'Explain quasar' }
          const answer = await request(alice, 'POST', '/chat', payload)
          assert.equal(answer.statusCode, 200, answer.body)
          assert.equal(answer.json().message.model, 'gpt-example-actual')
          assert.equal(answer.json().message.usage.source, 'litellm')
          assert.equal(answer.json().message.usage.totalTokens, 520)
          assert.equal(calls[0].model, 'openai/gpt-example')
          assert.equal(calls[0].api_key, 'alice-secret')
          assert.equal(calls[0].tools, undefined)
          assert.ok(
            JSON.stringify(calls[0].messages).includes('alice private source'),
          )
          assert.ok(
            !JSON.stringify(calls[0].messages).includes('bob private source'),
          )
          assert.ok(!JSON.stringify(calls[0].messages).includes('alice-secret'))
          assert.equal(
            (await request(alice, 'POST', '/chat', payload)).statusCode,
            200,
          )
          assert.equal(calls.length, 1)
          const conversationId = answer.json().conversationId
          assert.equal(
            (await request(bob, 'GET', '/conversations/' + conversationId))
              .statusCode,
            404,
          )
          assert.equal(
            (
              await request(alice, 'GET', '/conversations/' + conversationId)
            ).json().messages.length,
            2,
          )
          assert.equal(
            (
              await request(bob, 'POST', '/chat', {
                requestId: randomUUID(),
                conversationId,
                message: 'Read this',
              })
            ).statusCode,
            409,
          )
          await request(bob, 'PUT', '/settings/providers/openai', {
            key: 'bob-secret',
          })
          await request(bob, 'PATCH', '/model', {
            provider: 'openai',
            model: 'gpt-second',
          })
          assert.equal(
            (
              await request(bob, 'POST', '/chat', {
                requestId: randomUUID(),
                conversationId,
                message: 'Read this',
              })
            ).statusCode,
            404,
          )
          rejectCompletion = true
          const failed = await request(alice, 'POST', '/chat', {
            requestId: randomUUID(),
            conversationId,
            message: 'Another quasar question',
          })
          assert.equal(failed.statusCode, 429)
          assert.ok(!failed.body.includes('secret-upstream'))
          rejectCompletion = false
          await tx
            .update(k.sourceDocuments)
            .set({ visibility: 'SHARED' })
            .where(eq(k.sourceDocuments.id, documents[1].id))
          await tx.insert(k.documentShares).values({
            document_id: documents[1].id,
            learner_profile_id: alice.profile.id,
          })
          const cachedIds = new Map(),
            retrievalCache = {
              get: async (key) => cachedIds.get(key),
              put: async (key, value) => cachedIds.set(key, value),
            }
          assert.equal(
            (
              await retrieveContext(
                tx,
                alice.profile.id,
                alice.user.id,
                'quasar',
                { cache: retrievalCache, includePrivate: true },
              )
            ).passages.length,
            2,
          )
          await tx
            .delete(k.documentShares)
            .where(eq(k.documentShares.document_id, documents[1].id))
          assert.equal(
            (
              await retrieveContext(
                tx,
                alice.profile.id,
                alice.user.id,
                'quasar',
                { cache: retrievalCache, includePrivate: true },
              )
            ).passages.length,
            1,
            'revoked shares must be excluded even on a cached search',
          )
          const [board] = await tx
            .select()
            .from(t.educationBoards)
            .where(eq(t.educationBoards.code, 'CBSE'))
          const [grade] = await tx
            .select()
            .from(t.schoolClasses)
            .where(eq(t.schoolClasses.code, 'CLASS_11'))
          const [group] = await tx
            .select()
            .from(t.schoolGroups)
            .where(eq(t.schoolGroups.code, 'COMPUTER_MATHS'))
          await tx.insert(t.schoolDetails).values({
            learner_profile_id: alice.profile.id,
            education_board_id: board.id,
            school_class_id: grade.id,
            school_group_id: group.id,
          })
          for (const code of ['CBSE', 'CISCE']) {
            const [doc] = await tx
              .insert(k.sourceDocuments)
              .values({
                title: code + ' astrolabe textbook',
                document_type: 'TEXTBOOK',
                visibility: 'GLOBAL',
                status: 'APPROVED',
                checksum: randomUUID(),
                extraction: {
                  sections: [{ page: 3, text: code + ' astrolabe lesson' }],
                },
              })
              .returning()
            await tx.insert(k.knowledgeChunks).values({
              document_id: doc.id,
              chunk_content: code + ' astrolabe lesson',
              chunk_index: 0,
              page_number: 3,
            })
            const [resource] = await tx
              .insert(k.learningResources)
              .values({
                title: doc.title,
                source_document_id: doc.id,
                resource_type: 'TEXTBOOK',
                board_code: code,
                grade: '11',
                academic_year: 'ANY',
                language_code: 'English',
                visibility: 'GLOBAL',
                status: 'APPROVED',
              })
              .returning()
            await tx.insert(k.resourceFiles).values({
              resource_id: resource.id,
              source_url: `https://ncert.nic.in/fixture-${doc.id}.pdf`,
              position: 1,
              title: doc.title,
              document_id: doc.id,
              status: 'READY',
            })
          }
          const scoped = await retrieveContext(
            tx,
            alice.profile.id,
            alice.user.id,
            'astrolabe',
          )
          assert.equal(scoped.passages.length, 1)
          assert.ok(scoped.passages[0].text.startsWith('CBSE'))
          let summaryInput = ''
          const summary = await summarizeDocument(
            tx,
            documents[0],
            alice.user.id,
            {
              fetcher: async (url, options) => {
                summaryInput += JSON.stringify(
                  JSON.parse(options.body).messages,
                )
                return json({
                  choices: [
                    {
                      message: {
                        content: 'Quasar overview and last-page concept.',
                      },
                    },
                  ],
                })
              },
            },
          )
          assert.equal(summary.method, 'model')
          assert.ok(summaryInput.includes('LAST PAGE'))
          assert.equal(summary.coverage.extractedPages, 2)
          const compacted = await request(
            alice,
            'POST',
            '/conversations/' + conversationId + '/compact',
            {},
          )
          assert.equal(compacted.statusCode, 200, compacted.body)
          const [savedConversation] = await tx
            .select()
            .from(a.chatConversations)
            .where(eq(a.chatConversations.id, conversationId))
          assert.ok(savedConversation.memory.cipher.startsWith('v1.'))
          assert.ok(
            !JSON.stringify(savedConversation.memory).includes(
              'opaque-gateway-memory',
            ),
          )
          assert.equal(
            (
              await request(
                bob,
                'POST',
                '/conversations/' + conversationId + '/compact',
                {},
              )
            ).statusCode,
            404,
          )
          const continued = await request(alice, 'POST', '/chat', {
            requestId: randomUUID(),
            conversationId,
            message: 'Continue the same concepts',
          })
          assert.equal(continued.statusCode, 200, continued.body)
          assert.equal(continued.json().message.usage.inputTokens, 80)
          await request(alice, 'DELETE', '/settings/providers/openai', {})
          assert.equal(
            (await request(alice, 'GET', '/settings')).json().model,
            null,
          )
          assert.equal(
            (
              await request(alice, 'POST', '/chat', {
                requestId: randomUUID(),
                message: 'hi',
              })
            ).statusCode,
            409,
          )
        } finally {
          await app.close()
        }
        throw rollback
      }),
      (error) => error === rollback,
    )
  } finally {
    await client.end()
  }
})

test('conversation pin, rename, export, and single/bulk delete purge DB records, attachments, and memory', async () => {
  const url = process.env.TEST_DATABASE_URL
  assert.ok(url && new URL(url).pathname.endsWith('_test'))
  const { db, client } = connectDatabase(url)
  try {
    await migrate(db, {
      migrationsFolder: fileURLToPath(new URL('../drizzle', import.meta.url)),
    })
    await seedDatabase(db)
    const rollback = new Error('rollback fixture')
    await assert.rejects(
      db.transaction(async (tx) => {
        const [type] = await tx
          .select()
          .from(t.learnerTypes)
          .where(eq(t.learnerTypes.code, 'INDEPENDENT'))
        const people = []
        for (const label of ['pin-alice', 'pin-bob']) {
          const name = label.replace('-', '') + randomUUID().replaceAll('-', '')
          const [user] = await tx
            .insert(t.users)
            .values({
              first_name: label,
              username: name,
              email: name + '@example.test',
              password_hash: 'test-only',
            })
            .returning()
          const [profile] = await tx
            .insert(t.learnerProfiles)
            .values({ user_id: user.id, learner_type_id: type.id })
            .returning()
          const token = newToken()
          await tx.insert(t.sessions).values({
            user_id: user.id,
            token_hash: tokenHash(token),
            expires_at: new Date(Date.now() + 86400000),
          })
          people.push({
            user,
            profile,
            headers: {
              cookie: `${sessionCookie}=${token}`,
              'x-csrf-protection': '1',
            },
          })
        }
        const [alice, bob] = people
        const chat1Id = randomUUID(),
          chat2Id = randomUUID(),
          chat3Id = randomUUID(),
          bobChatId = randomUUID()
        await tx.insert(a.chatConversations).values([
          {
            id: chat1Id,
            user_id: alice.user.id,
            title: 'Older physics chat',
            memory: {
              cipher: 'v1.encrypted-memory',
              throughAt: new Date().toISOString(),
            },
            updated_at: new Date('2026-11-10T10:00:00Z'),
          },
          {
            id: chat2Id,
            user_id: alice.user.id,
            title: 'Latest chemistry chat',
            updated_at: new Date('2026-11-20T10:00:00Z'),
          },
          {
            id: chat3Id,
            user_id: alice.user.id,
            title: 'Third biology chat',
            updated_at: new Date('2026-11-15T10:00:00Z'),
          },
          {
            id: bobChatId,
            user_id: bob.user.id,
            title: 'Bob private chat',
            updated_at: new Date('2026-11-25T10:00:00Z'),
          },
        ])
        const turn1Id = randomUUID(),
          turn2Id = randomUUID()
        await tx.insert(a.chatTurns).values([
          {
            id: turn1Id,
            conversation_id: chat1Id,
            status: 'COMPLETE',
            user_content: 'What is Newton second law?',
            assistant_content: 'Force equals mass times acceleration.',
            provider: 'openai',
            model: 'gpt-example',
            created_at: new Date('2026-11-10T10:00:00Z'),
            completed_at: new Date('2026-11-10T10:00:05Z'),
          },
          {
            id: turn2Id,
            conversation_id: chat1Id,
            status: 'COMPLETE',
            user_content: 'Give a unit example.',
            assistant_content: '1 N = 1 kg m/s^2.',
            provider: 'openai',
            model: 'gpt-example',
            created_at: new Date('2026-11-10T10:01:00Z'),
            completed_at: new Date('2026-11-10T10:01:05Z'),
          },
        ])
        await tx.insert(learningEpisodes).values({
          user_id: alice.user.id,
          turn_id: turn1Id,
          topic_key: 'physics:newton-second-law',
          content: {
            subject: 'Physics',
            chapter: 'Laws of Motion',
            lesson: 'F=ma',
            summary: 'Second law of motion',
            understanding: 'demonstrated',
          },
        })
        await tx.insert(conversationMemoryJobs).values({
          conversation_id: chat1Id,
          status: 'DONE',
        })
        const exclusiveDocId = randomUUID(),
          sharedDocId = randomUUID()
        await tx.insert(k.sourceDocuments).values([
          {
            id: exclusiveDocId,
            title: 'exclusive.txt',
            original_filename: 'exclusive.txt',
            document_type: 'CHAT_ATTACHMENT',
            visibility: 'PRIVATE',
            owner_learner_profile_id: alice.profile.id,
            uploaded_by: alice.user.id,
            status: 'APPROVED',
            checksum: randomUUID(),
            classification: { conversationIds: [chat1Id] },
          },
          {
            id: sharedDocId,
            title: 'shared.txt',
            original_filename: 'shared.txt',
            document_type: 'CHAT_ATTACHMENT',
            visibility: 'PRIVATE',
            owner_learner_profile_id: alice.profile.id,
            uploaded_by: alice.user.id,
            status: 'APPROVED',
            checksum: randomUUID(),
            classification: { conversationIds: [chat1Id, chat2Id] },
          },
        ])

        const app = buildApp({ db: tx })
        const req = (person, method, path, body) =>
          app.inject({
            method,
            url: '/api/assistant' + path,
            headers: person.headers,
            ...(body !== undefined ? { payload: body } : {}),
          })
        try {
          const pinRes = await req(
            alice,
            'PATCH',
            '/conversations/' + chat1Id,
            {
              pinned: true,
              title: 'Newton Laws Notes',
            },
          )
          assert.equal(pinRes.statusCode, 200, pinRes.body)
          assert.equal(pinRes.json().pinned, true)
          assert.equal(pinRes.json().title, 'Newton Laws Notes')

          assert.equal(
            (
              await req(bob, 'PATCH', '/conversations/' + chat1Id, {
                title: 'Hijacked',
              })
            ).statusCode,
            404,
          )

          const listRes = await req(alice, 'GET', '/conversations')
          assert.equal(listRes.statusCode, 200, listRes.body)
          assert.equal(listRes.json()[0].id, chat1Id)
          assert.equal(listRes.json()[0].pinned, true)

          const searchRes = await req(
            alice,
            'GET',
            '/conversations/search?q=Newton',
          )
          assert.equal(searchRes.statusCode, 200, searchRes.body)
          assert.equal(searchRes.json()[0].id, chat1Id)
          assert.equal(searchRes.json()[0].pinned, true)

          const exportRes = await req(
            alice,
            'GET',
            '/conversations/' + chat1Id + '/export',
          )
          assert.equal(exportRes.statusCode, 200, exportRes.body)
          assert.equal(exportRes.json().title, 'Newton Laws Notes')
          assert.equal(exportRes.json().messages.length, 4)
          assert.equal(
            (await req(bob, 'GET', '/conversations/' + chat1Id + '/export'))
              .statusCode,
            404,
          )

          assert.equal(
            (await req(bob, 'DELETE', '/conversations/' + chat1Id)).statusCode,
            404,
          )
          const singleDel = await req(
            alice,
            'DELETE',
            '/conversations/' + chat1Id,
          )
          assert.equal(singleDel.statusCode, 200, singleDel.body)
          assert.equal(singleDel.json().deletedId, chat1Id)
          assert.equal(
            (await req(alice, 'GET', '/conversations/' + chat1Id)).statusCode,
            404,
          )
          assert.equal(
            (
              await tx
                .select()
                .from(learningEpisodes)
                .where(eq(learningEpisodes.turn_id, turn1Id))
            ).length,
            0,
          )
          assert.equal(
            (
              await tx
                .select()
                .from(conversationMemoryJobs)
                .where(eq(conversationMemoryJobs.conversation_id, chat1Id))
            ).length,
            0,
          )
          assert.equal(
            (
              await tx
                .select()
                .from(k.sourceDocuments)
                .where(eq(k.sourceDocuments.id, exclusiveDocId))
            ).length,
            0,
          )
          const [keptShared] = await tx
            .select()
            .from(k.sourceDocuments)
            .where(eq(k.sourceDocuments.id, sharedDocId))
          assert.deepEqual(keptShared.classification.conversationIds, [chat2Id])

          const bulkRes = await req(alice, 'DELETE', '/conversations', {
            ids: [chat2Id, chat3Id, bobChatId],
          })
          assert.equal(bulkRes.statusCode, 200, bulkRes.body)
          assert.deepEqual(
            new Set(bulkRes.json().deletedIds),
            new Set([chat2Id, chat3Id]),
          )
          assert.equal(
            (await req(alice, 'GET', '/conversations')).json().length,
            0,
          )
          assert.equal(
            (await req(bob, 'GET', '/conversations')).json().length,
            1,
          )
        } finally {
          await app.close()
        }
        throw rollback
      }),
      (error) => error === rollback,
    )
  } finally {
    await client.end()
  }
})
