import test from 'node:test'
import assert from 'node:assert/strict'
import Fastify from 'fastify'
import cookie from '@fastify/cookie'
import { PgDialect } from 'drizzle-orm/pg-core'
import { releaseWindow } from '../src/challenges/generation.js'
import { registerChallengeRoutes } from '../src/challenges/routes.js'
import {
  families,
  missingWeeklyFamilies,
  makeProblem,
} from '../src/challenges/catalog.js'
import { mark, hintSchema } from '../src/challenges/contracts.js'

test('weekly releases anchor at first publication and skip missed weeks', () => {
  const first = releaseWindow(
    '2026-12-01',
    false,
    new Date('2026-12-03T10:00Z'),
  )
  assert.equal(first.end, '2026-12-10T10:00:00.000Z')
  const later = releaseWindow(first.end, true, new Date('2026-12-26T12:00Z'))
  assert.deepEqual(later, {
    start: '2026-12-24T10:00:00.000Z',
    end: '2026-12-31T10:00:00.000Z',
  })
})
test('fresh weeks contain ten distinct challenges and existing weeks receive only their missing families', () => {
  const existing = ['above', 'gap', 'target', 'ranked'].map((family) => ({
    family,
    level: families[family].level,
  }))
  const fresh = missingWeeklyFamilies([], existing)
  assert.equal(new Set(fresh).size, 10)
  assert.ok(!fresh.includes('above'))
  const extra = missingWeeklyFamilies(existing, existing)
  assert.equal(extra.length, 6)
  const full = [
    ...existing,
    ...extra.map((family) => ({ family, level: families[family].level })),
  ]
  assert.equal(new Set(full.map((row) => row.family)).size, 10)
  assert.deepEqual(
    [0, 1, 2, 3].map(
      (level) => full.filter((row) => row.level === level).length,
    ),
    [3, 3, 2, 2],
  )
  assert.deepEqual(missingWeeklyFamilies(full, full), [])
})
test('every tier has independent public samples and private boundary cases', () => {
  for (const family of Object.keys(families)) {
    const { publicProblem, privateData } = makeProblem({
      family,
      title: 'Observe the sequence',
      setting: 'Read this sequence.',
      parameter: 3,
    })
    assert.equal(publicProblem.samples.length, 2)
    assert.equal(publicProblem.tests, undefined)
    const inputs = new Set(publicProblem.samples.map((c) => c.input))
    for (const c of privateData.tests) {
      assert.match(c.output, /^-?\d+$/)
      assert.ok(!inputs.has(c.input))
      inputs.add(c.input)
    }
    assert.ok(privateData.tests.some((c) => c.input.startsWith('256\n')))
    if (family === 'above') assert.equal(publicProblem.samples[0].output, '2')
  }
})
test('complexity marks reward correct general solutions', () => {
  const targets = { targetTime: 'O(n)', targetSpace: 'O(1)' }
  const optimal = { time: 'O(n)', space: 'O(1)', generalSolution: true }
  assert.deepEqual(mark(10, 10, optimal, targets), {
    solved: true,
    score: 100,
    timePoints: 15,
    spacePoints: 15,
  })
  assert.equal(mark(5, 10, optimal, targets).solved, false)
  assert.equal(
    mark(10, 10, { ...optimal, generalSolution: false }, targets).timePoints,
    0,
  )
})

test('Code Studio answers the submitted question using public context and prior turns', async (t) => {
  const app = Fastify()
  t.after(() => app.close())
  await app.register(cookie)
  const challengeId = '013b08a2-dac2-4e17-9b96-02f2cafb6272'
  const problem = { title: 'Clarity log', prompt: 'Count scores greater than 6.' }
  const dialect = new PgDialect()
  const db = {
    select: () => ({
      from() { return this },
      innerJoin() { return this },
      where() { return this },
      async limit() { return [{ id: 'learner' }] },
    }),
    async execute(query) {
      const { sql, params } = dialect.sqlToQuery(query)
      if (sql.includes('FROM coding_challenges')) {
        assert.match(sql, /^SELECT public_problem FROM/)
        assert.deepEqual(params, ['learner', challengeId])
        return [{ public_problem: problem }]
      }
      assert.match(sql, /FROM (quiz_attempts|assistant_settings)/)
      return []
    },
  }
  const answer = 'Scores equal to 6 are excluded because the comparison is strict.'
  const fetcher = t.mock.fn(async (url, request) => {
    if (url.endsWith('/utils/token_counter')) return Response.json({ total_tokens: 400 })
    assert.match(url, /\/chat\/completions$/)
    const { messages } = JSON.parse(request.body)
    assert.deepEqual(JSON.parse(messages.at(-1).content), {
      problem,
      language: 'python',
      studentDraft: 'scores = []',
      history: [{ question: 'What is the cutoff?', reply: 'The cutoff is 6.' }],
      question: 'Does 6 count?',
    })
    return Response.json({
      choices: [{ finish_reason: 'stop', message: { content: JSON.stringify({ reply: answer }) } }],
    })
  })
  registerChallengeRoutes(app, db, { fetcher })
  const request = {
    method: 'POST',
    url: '/api/coding/hint',
    cookies: { alp_session: 'x'.repeat(43) },
  }
  const payload = { challengeId, language: 'python', code: 'scores = []' }
  const blank = await app.inject({ ...request, payload: { ...payload, question: '  ' } })
  assert.equal(blank.statusCode, 400)
  assert.equal(fetcher.mock.callCount(), 0)

  const result = await app.inject({
    ...request,
    payload: {
      ...payload,
      question: '  Does 6 count?  ',
      history: [{ question: 'What is the cutoff?', reply: 'The cutoff is 6.' }],
    },
  })
  assert.equal(result.statusCode, 200, result.body)
  assert.deepEqual(result.json(), { reply: answer })
  assert.ok(!hintSchema.safeParse({ focus: 'trace' }).success)
})

test('GET /api/coding and /api/coding/history return full skill evaluation telemetry', async (t) => {
  const app = Fastify()
  t.after(() => app.close())
  await app.register(cookie)
  const challengeOne = '11111111-1111-4111-8111-111111111111'
  const challengeTwo = '22222222-2222-4222-8222-222222222222'
  const dialect = new PgDialect()
  const db = {
    select: () => ({
      from() {
        return this
      },
      innerJoin() {
        return this
      },
      where() {
        return this
      },
      async limit() {
        return [{ id: 'learner' }]
      },
    }),
    async execute(query) {
      const { sql } = dialect.sqlToQuery(query)
      if (sql.includes('LEFT JOIN LATERAL') && sql.includes('c.starts_at<=now()')) {
        return [
          {
            id: challengeOne,
            level: 0,
            family: 'above',
            public_problem: { title: 'Observatory Clarity Log' },
            starts_at: '2026-12-03T10:00:00Z',
            ends_at: '2026-12-10T10:00:00Z',
            solved: true,
            best_score: 100,
            best_time_points: 15,
            best_space_points: 15,
            runs: 2,
            submissions: 1,
            updated_at: '2026-12-04T12:00:00Z',
            last_attempt: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
            attempt_id: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
            attempt_mode: 'submit',
            attempt_language: 'python',
            attempt_result: {
              solved: true,
              score: 100,
              time: 'O(n)',
              space: 'O(1)',
              timePoints: 15,
              spacePoints: 15,
              runtimeMs: 42,
              peakKiB: 10240,
            },
            attempt_at: '2026-12-04T12:00:00Z',
          },
          {
            id: challengeTwo,
            level: 1,
            family: 'window',
            public_problem: { title: 'Track Lap Splits' },
            starts_at: '2026-12-03T10:00:00Z',
            ends_at: '2026-12-10T10:00:00Z',
            solved: false,
            best_score: null,
            best_time_points: null,
            best_space_points: null,
            runs: 0,
            submissions: 0,
            updated_at: null,
            last_attempt: null,
            attempt_id: null,
          },
        ]
      }
      if (sql.includes('AS "firstTrySolves"')) {
        return [
          {
            attempted: 1,
            solved: 1,
            firstTrySolves: 1,
            runs: 2,
            submissions: 1,
            avgBestScore: 100,
            correctnessEfficiency: 100,
            timeEfficiency: 100,
            spaceEfficiency: 100,
          },
        ]
      }
      if (sql.includes('GROUP BY c.level')) {
        return [
          {
            level: 0,
            total: 1,
            weeklyTotal: 1,
            attempted: 1,
            solved: 1,
            weeklyAttempted: 1,
            weeklySolved: 1,
            avgScore: 100,
            timeEfficiency: 100,
            spaceEfficiency: 100,
          },
          {
            level: 1,
            total: 1,
            weeklyTotal: 1,
            attempted: 0,
            solved: 0,
            weeklyAttempted: 0,
            weeklySolved: 0,
            avgScore: null,
            timeEfficiency: null,
            spaceEfficiency: null,
          },
        ]
      }
      if (sql.includes('GROUP BY c.family')) {
        return [
          {
            family: 'above',
            total: 1,
            attempted: 1,
            solved: 1,
            bestScore: 100,
            timeEfficiency: 100,
            spaceEfficiency: 100,
          },
        ]
      }
      if (sql.includes('GROUP BY language')) {
        return [
          {
            language: 'python',
            attempts: 3,
            runs: 2,
            submissions: 1,
            solvedChallenges: 1,
            avgRuntimeMs: 38,
            avgPeakKiB: 10240,
            submitRuntimeCount: 1,
            submitRuntimeSum: 42,
            submitPeakCount: 1,
            submitPeakSum: 10240,
          },
        ]
      }
      if (sql.includes('AS "isCurrentWeek"')) {
        return [
          {
            attempt_id: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
            challenge_id: challengeOne,
            attempt_mode: 'submit',
            attempt_language: 'python',
            state: 'done',
            attempt_result: {
              solved: true,
              score: 100,
              time: 'O(n)',
              space: 'O(1)',
              runtimeMs: 42,
              peakKiB: 10240,
            },
            attempt_at: '2026-12-04T12:00:00Z',
            level: 0,
            family: 'above',
            title: 'Observatory Clarity Log',
            isCurrentWeek: true,
          },
        ]
      }
      if (sql.includes('FROM coding_schedules')) return []
      if (sql.includes('WHERE c.user_id=') && sql.includes('c.ends_at<=now()')) {
        return [
          {
            id: challengeOne,
            level: 0,
            family: 'above',
            title: 'Past Clarity Log',
            weekEnded: '2026-11-30T10:00:00Z',
            solved: true,
            runs: 1,
            submissions: 1,
            bestScore: 100,
            bestTimePoints: 15,
            bestSpacePoints: 15,
            updatedAt: '2026-11-29T10:00:00Z',
            attempt_id: 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb',
            attempt_mode: 'submit',
            attempt_language: 'python',
            attempt_result: { time: 'O(n)', space: 'O(1)', runtimeMs: 35, peakKiB: 9600 },
            attempt_at: '2026-11-29T10:00:00Z',
          },
        ]
      }
      return []
    },
  }

  registerChallengeRoutes(app, db, {})
  const cookies = { alp_session: 'x'.repeat(43) }
  const overviewRes = await app.inject({ method: 'GET', url: '/api/coding', cookies })
  assert.equal(overviewRes.statusCode, 200, overviewRes.body)
  const overview = overviewRes.json()
  assert.equal(overview.metrics.weeklyTotal, 2)
  assert.equal(overview.metrics.weeklySolved, 1)
  assert.equal(overview.metrics.correctnessEfficiency, 100)
  assert.equal(overview.metrics.avgRuntimeMs, 42)
  assert.equal(overview.metrics.avgPeakKiB, 10240)
  assert.equal(overview.items[0].topic, 'Threshold Counting')
  assert.equal(overview.items[0].bestCorrectnessPoints, 70)
  assert.equal(overview.items[0].lastTelemetry.language, 'python')
  assert.equal(overview.breakdowns.byDifficulty.length, 4)
  assert.equal(overview.breakdowns.byLanguage[0].language, 'python')
  assert.equal(overview.recentAttempts[0].score, 100)

  const historyRes = await app.inject({
    method: 'GET',
    url: '/api/coding/history',
    cookies,
  })
  assert.equal(historyRes.statusCode, 200, historyRes.body)
  const history = historyRes.json()
  assert.equal(history.items[0].topic, 'Threshold Counting')
  assert.equal(history.items[0].bestCorrectnessPoints, 70)
  assert.equal(history.items[0].lastTelemetry.runtimeMs, 35)
})
