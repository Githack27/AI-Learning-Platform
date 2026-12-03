import test from 'node:test'
import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { sql } from 'drizzle-orm'
import { eligibleMilestones } from '../src/exams/contracts.js'
import {
  changeExam,
  startExam,
  examList,
  expireExams,
} from '../src/exams/service.js'
import { seal, unseal } from '../src/assistant/secrets.js'
import { connectDatabase } from '../src/db/client.js'

test('only verified coverage qualifies, including both compulsory milestones when crossed together', () => {
  const check = (complete, total, inventoryKnown = true, verifiedTopics = 0) =>
    eligibleMilestones({ complete, total, inventoryKnown, verifiedTopics })
  assert.deepEqual(check(0, 0, false, 0), [])
  assert.deepEqual(check(2, 4, false, 2), ['MONTHLY'])
  assert.deepEqual(check(2, 5), [])
  assert.deepEqual(check(3, 5), ['HALF'])
  assert.deepEqual(check(5, 5), ['HALF', 'FULL'])
})

test(
  'supervised written attempts enforce isolation, finality, three warnings, and deferred scores',
  { skip: !process.env.TEST_DATABASE_URL },
  async () => {
    assert.ok(new URL(process.env.TEST_DATABASE_URL).pathname.endsWith('_test'))
    const { db, client } = connectDatabase(process.env.TEST_DATABASE_URL)
    const owner = randomUUID(),
      other = randomUUID()
    const bytes = Buffer.alloc(224)
    bytes[0] = 255
    bytes[1] = 216
    const frame = bytes.toString('base64'),
      check = async () => Response.json({ signal: 'clear' })
    const paper = {
      questions: [
        {
          prompt: 'Explain the result.',
          marks: 3,
          markingGuide: 'internal grading rubric',
        },
      ],
    }
    const session = 'test-session'
    async function insert(kind) {
      const id = randomUUID()
      await db.execute(sql`INSERT INTO learning_exams(id,user_id,milestone_key,kind,subject,title,coverage,status,minutes,question_count,paper_cipher)
        VALUES(${id},${owner},${kind},${kind},'Maths','Written reasoning','{}','READY',15,1,${seal(JSON.stringify(paper), owner, 'exam-paper:' + id)})`)
      return id
    }
    try {
      for (const id of [owner, other])
        await db.execute(sql`INSERT INTO users(id,first_name,username,email,password_hash)
        VALUES(${id},'Exam fixture',${id},${id + '@example.test'},'unused')`)
      assert.deepEqual(Array.from(await examList(db, owner)), [])
      const id = await insert('HALF')
      const blocked = await startExam(db, owner, id, session, frame, async () =>
        Response.json({ signal: 'face_missing' }),
      )
      assert.equal(blocked.started, false)
      const attempt = await startExam(db, owner, id, session, frame, check)
      assert.deepEqual(attempt.questions, [
        { prompt: 'Explain the result.', marks: 3 },
      ])
      const identity = { owner, id, session, token: attempt.token }
      for (const mutation of [
        { owner: other },
        { session: 'secondary' },
        { token: 'x'.repeat(43) },
      ])
        await assert.rejects(
          changeExam(db, { ...identity, ...mutation }, 'save', {
            seq: 1,
            answers: ['Private draft.'],
          }),
          { statusCode: 403 },
        )
      await assert.rejects(startExam(db, owner, id, session, frame, check), {
        statusCode: 409,
      })
      await changeExam(db, identity, 'save', {
        seq: 2,
        answers: ['Correct revision'],
      })
      await changeExam(db, identity, 'save', {
        seq: 1,
        answers: ['Stale revision'],
      })
      const frozen = await changeExam(
        db,
        identity,
        'camera',
        { seq: 1, frame },
        check,
      )
      assert.equal(frozen.signal, 'frozen')
      const event = { signal: 'clipboard', eventId: randomUUID() }
      assert.equal(
        (await changeExam(db, identity, 'incident', event)).warnings,
        1,
      )
      assert.equal(
        (await changeExam(db, identity, 'incident', event)).warnings,
        1,
      )
      for (let n = 2; n <= 3; n++) {
        await db.execute(
          sql`UPDATE learning_exams SET last_warning_at=now()-interval '30 seconds' WHERE id=${id}`,
        )
        const state = await changeExam(db, identity, 'incident', {
          signal: 'left_room',
          eventId: randomUUID(),
        })
        assert.equal(state.warnings, n)
        assert.equal(state.status, n === 3 ? 'FAILED' : 'ACTIVE')
      }
      assert.equal(
        (
          await changeExam(db, identity, 'submit', {
            seq: 3,
            answers: ['Too late'],
          })
        ).status,
        'FAILED',
      )
      const [stored] = await db.execute(
        sql`SELECT answers_cipher FROM learning_exams WHERE id=${id}`,
      )
      assert.deepEqual(
        JSON.parse(unseal(stored.answers_cipher, owner, 'exam-answers:' + id)),
        ['Correct revision'],
      )
      const full = await insert('FULL'),
        opened = await startExam(db, owner, full, session, frame, check)
      const final = await changeExam(
        db,
        { owner, id: full, session, token: opened.token },
        'submit',
        { seq: 1, answers: ['My reasoning.'] },
      )
      assert.equal(final.status, 'SUBMITTED')
      await db.execute(
        sql`UPDATE learning_exams SET result='{"score":2,"outOf":3}' WHERE id=${full}`,
      )
      assert.equal(
        (await examList(db, owner)).find((r) => r.id === full).result,
        null,
      )
      await db.execute(
        sql`UPDATE learning_exams SET status='PUBLISHED',published_at=now() WHERE id=${full}`,
      )
      assert.equal(
        (await examList(db, owner)).find((r) => r.id === full).result.score,
        2,
      )
      const monthly = await insert('MONTHLY')
      await startExam(db, owner, monthly, session, frame, check)
      await db.execute(
        sql`UPDATE learning_exams SET camera_until=now()-interval '1 second' WHERE id=${monthly}`,
      )
      await expireExams(db, owner)
      const interrupted = (await examList(db, owner)).find(
        (r) => r.id === monthly,
      )
      assert.equal(interrupted.end_reason, 'supervision_interrupted')
      assert.equal(interrupted.warnings, 0)
    } finally {
      try {
        await db.execute(sql`DELETE FROM users WHERE id IN (${owner},${other})`)
      } finally {
        await client.end()
      }
    }
  },
)
