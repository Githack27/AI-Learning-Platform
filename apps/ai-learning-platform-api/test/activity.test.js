import { test } from 'node:test'
import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { fileURLToPath } from 'node:url'
import { eq, sql } from 'drizzle-orm'
import { migrate } from 'drizzle-orm/postgres-js/migrator'
import { connectDatabase } from '../src/db/client.js'
import { seedDatabase } from '../src/db/seed.js'
import { buildApp } from '../src/app.js'
import { newToken, tokenHash, sessionCookie } from '../src/auth/security.js'
import * as t from '../src/db/schema.js'
import * as a from '../src/db/assistant-schema.js'
import { dailyPuzzles, puzzleProgress } from '../src/db/puzzle-schema.js'
import { homework } from '../src/db/homework-schema.js'
import { learnerNotes } from '../src/db/notes-schema.js'
import { istDayKey } from '../src/activity/service.js'

test('activity endpoint aggregates daily activity from chat and daily puzzle alone for owner only', async () => {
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
        for (const label of ['act-alice', 'act-bob', 'act-carol']) {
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
          await tx
            .insert(t.learnerProfiles)
            .values({ user_id: user.id, learner_type_id: type.id })
          const token = newToken()
          await tx.insert(t.sessions).values({
            user_id: user.id,
            token_hash: tokenHash(token),
            expires_at: new Date(Date.now() + 86400000),
          })
          people.push({
            user,
            headers: {
              cookie: `${sessionCookie}=${token}`,
              'x-csrf-protection': '1',
            },
          })
        }
        const [alice, bob, carol] = people
        const today = istDayKey()
        const yesterday = istDayKey(new Date(Date.now() - 86400000))
        const todayNoon = new Date(`${today}T12:00:00+05:30`)
        const yesterdayNoon = new Date(`${yesterday}T12:00:00+05:30`)

        const convId = randomUUID(),
          bobConvId = randomUUID()
        await tx.insert(a.chatConversations).values([
          { id: convId, user_id: alice.user.id, title: 'Sets' },
          { id: bobConvId, user_id: bob.user.id, title: 'Bob chat' },
        ])
        await tx.insert(a.chatTurns).values([
          {
            id: randomUUID(),
            conversation_id: convId,
            status: 'COMPLETE',
            user_content: 'Explain sets',
            assistant_content: 'A set is well defined.',
            provider: 'openai',
            model: 'gpt-example',
            created_at: todayNoon,
            completed_at: todayNoon,
          },
          {
            id: randomUUID(),
            conversation_id: convId,
            status: 'FAILED',
            user_content: 'Retry',
            provider: 'openai',
            model: 'gpt-example',
            created_at: todayNoon,
          },
          {
            id: randomUUID(),
            conversation_id: bobConvId,
            status: 'COMPLETE',
            user_content: 'Bob turn',
            assistant_content: 'Bob answer',
            provider: 'openai',
            model: 'gpt-example',
            created_at: todayNoon,
            completed_at: todayNoon,
          },
        ])
        for (const day of [today, yesterday]) {
          await tx
            .insert(dailyPuzzles)
            .values({ day, content: { title: 'Puzzle', question: 'Q', hints: [] } })
            .onConflictDoNothing()
        }
        await tx.insert(puzzleProgress).values({
          user_id: alice.user.id,
          day: yesterday,
          status: 'SOLVED',
          attempts: 1,
          completed_at: yesterdayNoon,
        })
        await tx.insert(homework).values({
          id: randomUUID(),
          user_id: carol.user.id,
          content: { title: 'Worksheet', subject: 'Maths' },
          key_cipher: 'v1.test',
          status: 'submitted',
          submitted_at: todayNoon,
          created_at: yesterdayNoon,
          due_at: todayNoon,
        })
        await tx.insert(learnerNotes).values({
          id: randomUUID(),
          user_id: carol.user.id,
          title: 'Set notes',
          topic: 'Mathematics',
          format: 'txt',
          revision: randomUUID(),
          bytes: 12,
          excerpt: 'Set summary',
          search_vector: sql`to_tsvector('english', 'Set notes')`,
          created_at: todayNoon,
          updated_at: todayNoon,
        })

        const app = buildApp({ db: tx })
        try {
          assert.equal((await app.inject('/api/activity')).statusCode, 401)
          const res = await app.inject({
            method: 'GET',
            url: '/api/activity',
            headers: alice.headers,
          })
          assert.equal(res.statusCode, 200, res.body)
          const body = res.json()
          assert.equal(body.today, today)
          assert.equal(body.week.length, 7)
          assert.ok(body.streakDays >= 2)
          const todayEntry = body.week.find((entry) => entry.isToday)
          assert.ok(todayEntry)
          assert.equal(todayEntry.active, true)
          assert.equal(todayEntry.count, 1)
          assert.deepEqual(todayEntry.categories, { chat: 1, puzzle: 0 })

          const carolRes = await app.inject({
            method: 'GET',
            url: '/api/activity',
            headers: carol.headers,
          })
          assert.equal(carolRes.statusCode, 200, carolRes.body)
          const carolBody = carolRes.json()
          const carolToday = carolBody.week.find((entry) => entry.isToday)
          assert.ok(carolToday)
          assert.equal(carolToday.active, false)
          assert.equal(carolBody.streakDays, 0)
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
