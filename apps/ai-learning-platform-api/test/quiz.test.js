import { test } from 'node:test'
import assert from 'node:assert/strict'
import { randomUUID, randomBytes } from 'node:crypto'
import { buildPaper, publicPaper, gradePaper } from '../src/quiz/paper.js'
import {
  answerInput,
  indiaDay,
  indiaMonth,
  cohort,
} from '../src/quiz/service.js'
import { rankingScore, startQuizWorker } from '../src/quiz/leaderboard.js'

test('quiz papers respect subject groups and public questions contain no answer key', () => {
  for (const grade of [11, 12])
    for (const subjects of [
      ['ENGLISH', 'MATHEMATICS', 'PHYSICS', 'CHEMISTRY', 'COMPUTER_SCIENCE'],
      ['ENGLISH', 'MATHEMATICS', 'PHYSICS', 'CHEMISTRY', 'BIOLOGY'],
      [
        'ENGLISH',
        'ACCOUNTANCY',
        'ECONOMICS',
        'COMMERCE',
        'COMPUTER_APPLICATIONS',
      ],
      ['ENGLISH', 'HISTORY', 'GEOGRAPHY', 'POLITICAL_SCIENCE', 'ECONOMICS'],
      ['ENGLISH', 'PHYSICS', 'CHEMISTRY', 'BOTANY', 'ZOOLOGY'],
    ]) {
      const paper = buildPaper(grade, subjects),
        view = publicPaper(paper)
      assert.equal(paper.length, 12)
      assert.equal(new Set(paper.map((q) => q.id)).size, 12)
      assert.ok(
        paper.every((q) => subjects.includes(q.subject.replaceAll(' ', '_'))),
      )
      assert.deepEqual(
        new Set(view.map((q) => q.id)),
        new Set(paper.map((q) => q.id)),
      )
      for (const q of view) {
        assert.equal(q.correctOption, undefined)
        assert.ok(
          !q.prompt.slice(0, -1).includes('?'),
          'Question text must not contain broken math symbols',
        )
        assert.ok(
          q.options.every((o) => !o.label.includes('?')),
          'Answer choices must not contain broken math symbols',
        )
        assert.equal(q.options.length, 4)
        assert.equal(new Set(q.options.map((o) => o.id)).size, 4)
        assert.equal(new Set(q.options.map((o) => o.label)).size, 4)
      }
      assert.deepEqual(
        gradePaper(
          paper,
          Object.fromEntries(paper.map((q) => [q.id, q.correctOption])),
        ),
        { correct: 12, points: 120 },
      )
      assert.deepEqual(gradePaper(paper, {}), { correct: 0, points: 0 })
    }
})
test('junior quiz generation covers every supported class and multiple subjects', () => {
  for (let grade = 1; grade <= 10; grade++) {
    const paper = buildPaper(grade, [])
    assert.equal(paper.length, 12)
    assert.ok(new Set(paper.map((q) => q.subject)).size >= 3)
    for (const q of paper)
      assert.equal(new Set(q.options.map((o) => o.label)).size, 4)
  }
})
test('quiz answers reject arbitrary fields, invalid IDs, excessive answers and invalid versions', () => {
  assert.ok(
    answerInput.safeParse({ seq: 1, answers: { [randomUUID()]: randomUUID() } })
      .success,
  )
  for (const input of [
    { seq: 0, answers: {} },
    { seq: 1, answers: { hello: 'world' } },
    { seq: 1, answers: {}, points: 999 },
    {
      seq: 1,
      answers: Object.fromEntries(
        Array.from({ length: 13 }, () => [randomUUID(), randomUUID()]),
      ),
    },
  ])
    assert.equal(answerInput.safeParse(input).success, false)
})
test('quiz calendar respects India month boundaries and points outrank completion time', () => {
  assert.equal(indiaDay(new Date('2026-12-03T18:29:59Z')), '2026-12-03')
  assert.equal(indiaDay(new Date('2026-12-03T18:30:00Z')), '2026-12-04')
  assert.equal(indiaMonth(new Date('2026-12-03T18:30:00Z')), '2026-12-01')
  assert.equal(indiaMonth(new Date('2026-12-31T18:30:00Z')), '2027-01-01')
  assert.ok(
    rankingScore({ points: 10, elapsed_ms: 900000 }) >
      rankingScore({ points: 0, elapsed_ms: 0 }),
  )
  assert.ok(
    rankingScore({ points: 20, elapsed_ms: 1000 }) >
      rankingScore({ points: 20, elapsed_ms: 2000 }),
  )
})

const databaseUrl = process.env.TEST_DATABASE_URL
test(
  'quiz backend persists shared papers, enforces one attempt and publishes live rankings',
  { skip: !databaseUrl },
  async () => {
    assert.ok(
      new URL(databaseUrl).pathname.endsWith('_test'),
      'Only use a dedicated test database',
    )
    const [
      { connectDatabase },
      { migrate },
      { seedDatabase },
      { sql },
      { buildApp },
      { tokenHash },
      { unseal, seal },
      redisModule,
    ] = await Promise.all([
      import('../src/db/client.js'),
      import('drizzle-orm/postgres-js/migrator'),
      import('../src/db/seed.js'),
      import('drizzle-orm'),
      import('../src/app.js'),
      import('../src/auth/security.js'),
      import('../src/assistant/secrets.js'),
      import('ioredis'),
    ])
    const { db, client } = connectDatabase(databaseUrl, { max: 4 })
    const { fileURLToPath } = await import('node:url')
    await migrate(db, {
      migrationsFolder: fileURLToPath(new URL('../drizzle', import.meta.url)),
    })
    await seedDatabase(db)
    const redisUrl = process.env.REDIS_URL
      ? new URL(process.env.REDIS_URL)
      : null
    if (redisUrl) redisUrl.pathname = '/8'
    const redis = redisUrl
      ? new redisModule.default(redisUrl.toString(), {
          maxRetriesPerRequest: 1,
        })
      : undefined
    process.env.AI_CREDENTIALS_KEY ||= 'a1'.repeat(32)
    const app = buildApp({ db, rateLimitRedis: redis, authLimit: 1000 })
    startQuizWorker(app, db, redis)
    const users = Array.from({ length: 5 }, () => randomUUID()),
      tokens = users.map(() => randomBytes(32).toString('base64url'))
    const prefix = 'QUIZ_' + randomUUID().slice(0, 8)
    let boardId, reader, streamController
    const headers = (index) => ({
      'x-csrf-protection': '1',
      cookie: 'alp_session=' + tokens[index],
    })
    const call = (index, url, body, extra = {}) =>
      app.inject({
        method: body === undefined ? 'GET' : 'POST',
        url,
        headers: { ...headers(index), ...extra },
        ...(body === undefined ? {} : { payload: body }),
      })
    try {
      const [fixtureBoard] = await db.execute(
        sql`INSERT INTO education_boards(code,name) VALUES(${prefix},'Quiz fixture board') RETURNING id`,
      )
      boardId = fixtureBoard.id
      const groups = await db.execute(
        sql`SELECT id,code FROM school_groups WHERE code IN ('COMPUTER_MATHS','BIO_MATHS')`,
      )
      const computer = groups.find((g) => g.code === 'COMPUTER_MATHS').id,
        biology = groups.find((g) => g.code === 'BIO_MATHS').id
      const [type] = await db.execute(
        sql`SELECT id FROM learner_types WHERE code='SCHOOL'`,
      )
      const classes = await db.execute(
        sql`SELECT id,code FROM school_classes WHERE code IN ('CLASS_11','CLASS_1')`,
      )
      for (let i = 0; i < users.length; i++) {
        await db.execute(
          sql`INSERT INTO users(id,first_name,username,email,password_hash)VALUES(${users[i]},${'Learner ' + i},${prefix + '_' + i},${prefix + '_' + i + '@example.test'},'unused')`,
        )
        const [profile] = await db.execute(
          sql`INSERT INTO learner_profiles(user_id,learner_type_id)VALUES(${users[i]},${type.id})RETURNING id`,
        )
        await db.execute(
          sql`INSERT INTO school_learner_details(learner_profile_id,education_board_id,school_class_id,school_group_id)VALUES(${profile.id},${boardId},${classes.find((c) => c.code === (i === 4 ? 'CLASS_1' : 'CLASS_11')).id},${i === 4 ? null : i === 2 ? biology : computer})`,
        )
        await db.execute(
          sql`INSERT INTO user_preferences(learner_profile_id,timezone)VALUES(${profile.id},'Asia/Kolkata')`,
        )
        await db.execute(
          sql`INSERT INTO sessions(token_hash,user_id,expires_at)VALUES(${tokenHash(tokens[i])},${users[i]},now()+interval '1 hour')`,
        )
      }
      // Browsing is read-only: an empty month stays empty until explicitly published.
      for (let repeat = 0; repeat < 2; repeat++)
        assert.equal((await call(0, '/api/quizzes')).json().quiz, null)
      const [{ count: beforePublish }] = await db.execute(
        sql`SELECT count(*)::int AS count FROM shared_quizzes WHERE board_id=${boardId}`,
      )
      assert.equal(beforePublish, 0)
      for (const i of [0, 2, 4]) {
        const scope = await cohort(db, users[i]),
          id = randomUUID()
        const subjectRows = scope.group_id
          ? await db.execute(
              sql`SELECT s.code FROM school_group_subjects gs JOIN subjects s ON s.id=gs.subject_id WHERE gs.school_group_id=${scope.group_id} AND gs.is_included`,
            )
          : []
        const paper = buildPaper(
          scope.grade,
          subjectRows.map((s) => s.code),
        )
        await db.execute(
          sql`INSERT INTO shared_quizzes(id,day,cohort_key,board_id,class_id,group_id,title,paper_cipher,question_count,status,opens_at,closes_at)VALUES(${id},${indiaDay()},${scope.key},${boardId},${scope.class_id},${scope.group_id},'Monthly Quiz',${seal(JSON.stringify(paper), id, 'shared-quiz')},12,'PUBLISHED',now()-interval '1 minute',now()+interval '1 day')`,
        )
      }
      const listings = []
      for (let i = 0; i < users.length; i++) {
        const response = await call(i, '/api/quizzes')
        assert.equal(response.statusCode, 200, response.body)
        listings.push(response.json())
      }
      assert.equal(listings[0].quiz.id, listings[1].quiz.id)
      assert.notEqual(listings[0].quiz.id, listings[2].quiz.id)
      assert.notEqual(listings[0].quiz.id, listings[4].quiz.id)
      assert.ok(!JSON.stringify(listings).includes('correctOption'))
      const quizId = listings[0].quiz.id
      const denied = await call(2, `/api/quizzes/${quizId}/start`, {
        accepted: true,
      })
      assert.equal(denied.statusCode, 409)
      const starts = []
      for (const i of [0, 1, 3]) {
        const response = await call(i, `/api/quizzes/${quizId}/start`, {
          accepted: true,
        })
        assert.equal(response.statusCode, 200, response.body)
        starts[i] = response.json()
      }
      assert.deepEqual(
        new Set(starts[0].questions.map((q) => q.id)),
        new Set(starts[1].questions.map((q) => q.id)),
      )
      assert.ok(!JSON.stringify(starts[0]).includes('correctOption'))
      assert.equal(
        (await call(0, `/api/quizzes/${quizId}/start`, { accepted: true }))
          .statusCode,
        409,
      )
      assert.equal(
        (
          await call(
            1,
            `/api/quizzes/attempts/${starts[0].id}/heartbeat`,
            { seq: 1, answers: {} },
            { 'x-quiz-access': starts[0].accessToken },
          )
        ).statusCode,
        403,
      )
      assert.equal(
        (
          await call(
            0,
            `/api/quizzes/attempts/${starts[0].id}/heartbeat`,
            { seq: 1, answers: {} },
            { 'x-quiz-access': 'x'.repeat(43) },
          )
        ).statusCode,
        403,
      )
      const profileChange = await app.inject({
        method: 'PATCH',
        url: '/api/profile/school-group',
        headers: headers(0),
        payload: { school_group_id: biology },
      })
      assert.equal(profileChange.statusCode, 409)
      const [privateQuiz] = await db.execute(
        sql`SELECT paper_cipher FROM shared_quizzes WHERE id=${quizId}`,
      )
      const paper = JSON.parse(
        unseal(privateQuiz.paper_cipher, quizId, 'shared-quiz'),
      )
      const answers = Object.fromEntries(
        paper.map((q) => [q.id, q.correctOption]),
      )
      const lease = await call(
        0,
        `/api/quizzes/attempts/${starts[0].id}/heartbeat`,
        { seq: 1, answers },
        { 'x-quiz-access': starts[0].accessToken },
      )
      assert.equal(lease.statusCode, 200, lease.body)
      const result = await call(
        0,
        `/api/quizzes/attempts/${starts[0].id}/submit`,
        { seq: 2, answers },
        { 'x-quiz-access': starts[0].accessToken },
      )
      assert.equal(result.statusCode, 200, result.body)
      assert.equal(result.json().attempt.points, 120)
      // A previous date in the same month must still consume the monthly attempt.
      await db.execute(
        sql`UPDATE quiz_attempts SET day=${indiaMonth()} WHERE id=${starts[0].id}`,
      )

      assert.equal(
        (await call(0, `/api/quizzes/${quizId}/start`, { accepted: true }))
          .statusCode,
        409,
      )
      const forged = await call(
        3,
        `/api/quizzes/attempts/${starts[3].id}/heartbeat`,
        { seq: 1, answers: { [randomUUID()]: randomUUID() } },
        { 'x-quiz-access': starts[3].accessToken },
      )
      assert.equal(forged.statusCode, 400)
      await call(
        3,
        `/api/quizzes/attempts/${starts[3].id}/heartbeat`,
        { seq: 1, answers },
        { 'x-quiz-access': starts[3].accessToken },
      )
      await db.execute(
        sql`UPDATE quiz_attempts SET deadline=now()-interval '1 second',lease_expires_at=now()+interval '10 seconds' WHERE id=${starts[3].id}`,
      )
      const timed = await call(
        3,
        `/api/quizzes/attempts/${starts[3].id}/submit`,
        { seq: 2, answers: {} },
        { 'x-quiz-access': starts[3].accessToken },
      )
      assert.equal(timed.json().attempt.status, 'TIMED_OUT')
      assert.equal(timed.json().attempt.points, 120)
      const forfeit = await call(
        1,
        `/api/quizzes/attempts/${starts[1].id}/forfeit`,
        {},
        { 'x-quiz-access': starts[1].accessToken },
      )
      assert.equal(forfeit.json().attempt.status, 'FORFEITED')
      const bioStart = await call(
        2,
        `/api/quizzes/${listings[2].quiz.id}/start`,
        { accepted: true },
      )
      assert.equal(bioStart.statusCode, 200, bioStart.body)
      await db.execute(
        sql`UPDATE quiz_attempts SET lease_expires_at=now()-interval '1 second' WHERE id=${bioStart.json().id}`,
      )
      const lostSession = (await call(2, '/api/quizzes')).json()
      assert.equal(lostSession.attempt.status, 'FORFEITED')
      assert.equal(
        (
          await call(2, `/api/quizzes/${listings[2].quiz.id}/start`, {
            accepted: true,
          })
        ).statusCode,
        409,
      )
      assert.equal(
        (await call(1, `/api/quizzes/${quizId}/start`, { accepted: true }))
          .statusCode,
        409,
      )
      // Fresh profile state includes the stored core subject list.
      const me = await call(0, '/api/auth/me')
      assert.equal(me.json().profile.details.group_code, 'COMPUTER_MATHS')
      assert.ok(
        me
          .json()
          .profile.details.group_subjects.some(
            (s) => s.code === 'COMPUTER_SCIENCE',
          ),
      )
      const address = await app.listen({ port: 0, host: '127.0.0.1' })
      streamController = new AbortController()
      const stream = await fetch(address + `/api/quizzes/${quizId}/events`, {
        headers: headers(0),
        signal: streamController.signal,
      })
      assert.equal(stream.status, 200)
      reader = stream.body.getReader()
      const first = await reader.read()
      assert.ok(
        new TextDecoder().decode(first.value).includes('event: leaderboard'),
      )
      const until = Date.now() + 15000
      let board
      while (Date.now() < until) {
        board = (await call(0, `/api/quizzes/${quizId}/leaderboard`)).json()
        if (board.yourRank && board.total >= 2) break
        await new Promise((resolve) => setTimeout(resolve, 200))
      }
      assert.ok(board.yourRank, JSON.stringify(board))
      assert.equal(board.total, 2)
      assert.equal(board.entries[0].points, 120)
      assert.equal(board.publicationPending, false)
      assert.ok(board.entries.every((e) => !('user_id' in e)))
      assert.equal(
        (await call(2, `/api/quizzes/${quizId}/leaderboard`)).statusCode,
        404,
      )
      const changed = await app.inject({
        method: 'PATCH',
        url: '/api/profile/school-group',
        headers: headers(0),
        payload: { school_group_id: biology },
      })
      assert.equal(changed.statusCode, 200, changed.body)
      const newQuiz = (await call(0, '/api/quizzes')).json()
      assert.equal(
        (
          await call(0, `/api/quizzes/${newQuiz.quiz.id}/start`, {
            accepted: true,
          })
        ).statusCode,
        409,
      )
    } finally {
      await reader?.cancel().catch(() => {})
      streamController?.abort()
      await app.close()
      if (boardId) {
        const quizzes = await db.execute(
          sql`SELECT id FROM shared_quizzes WHERE board_id=${boardId}`,
        )
        for (const q of quizzes) {
          if (redis)
            await redis.del(
              'quiz:ranks:' + q.id,
              'quiz:ranks-ready:' + q.id,
              'quiz:board:' + q.id,
              'quiz:rebuild:' + q.id,
            )
          await db.execute(sql`DELETE FROM quiz_attempts WHERE quiz_id=${q.id}`)
        }
        await db.execute(
          sql`DELETE FROM shared_quizzes WHERE board_id=${boardId}`,
        )
      }
      for (const id of users)
        await db.execute(sql`DELETE FROM users WHERE id=${id}`)
      if (boardId)
        await db.execute(sql`DELETE FROM education_boards WHERE id=${boardId}`)
      redis?.disconnect()
      await client.end()
    }
  },
)
