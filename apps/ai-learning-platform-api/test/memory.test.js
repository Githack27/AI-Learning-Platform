import { test } from 'node:test'
import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { PgDialect } from 'drizzle-orm/pg-core'
import {
  recallTerms,
  recallDateRange,
  packRecall,
  recallContext,
  searchConversations,
} from '../src/assistant/recall.js'
import {
  lessonCaptureSchema,
  validatedLessons,
  redactRecall,
} from '../src/assistant/memory-contracts.js'
import {
  memoryBatch,
  processMemoryJob,
} from '../src/assistant/memory-worker.js'
import { validateEvidence } from '../src/assessments/contracts.js'
import { contextMessages } from '../src/assistant/routes.js'
import { learningHistory } from '../src/assistant/learning-history.js'

test('recall builds bounded, literal search terms instead of accepting query operators', () => {
  assert.equal(
    recallTerms('Can you find our previous chat about maths sets?'),
    'mathematics | sets',
  )
  assert.equal(recallTerms('Tell me more about that'), '')
  assert.equal(recallTerms('What subjects and lessons have I covered?'), '')
  const terms = recallTerms("sets'); DROP TABLE users; -- !! & | :*")
  assert.ok(!/[();:'&*!-]/.test(terms))
  assert.ok(recallTerms('Tamil தமிழ் mathematics').includes('தமிழ்'))
  assert.ok(
    recallTerms(
      Array(50)
        .fill(0)
        .map((_, i) => 'term' + i)
        .join(' '),
    ).split(' | ').length <= 10,
  )
})
test('relative date recall uses Indian calendar boundaries', () => {
  const now = new Date('2026-12-02T02:00:00Z')
  const yesterday = recallDateRange('what did we learn yesterday?', now)
  assert.equal(yesterday.from.toISOString(), '2026-11-30T18:30:00.000Z')
  assert.equal(yesterday.to.toISOString(), '2026-12-01T18:30:00.000Z')
  const week = recallDateRange('last week', now)
  assert.equal(week.from.toISOString(), '2026-11-22T18:30:00.000Z')
  assert.equal(week.to.toISOString(), '2026-11-29T18:30:00.000Z')
  assert.equal(
    recallDateRange('on 2026-11-15', now).from.toISOString(),
    '2026-11-14T18:30:00.000Z',
  )
})
test('recall includes source links and never exceeds its prompt budget or repeats credentials', () => {
  const rows = Array.from({ length: 20 }, () => ({
    id: randomUUID(),
    conversation_id: randomUUID(),
    title: 'Set membership',
    created_at: new Date(),
    student: 'API_KEY=private-token\nHow do sets work?',
    tutor:
      '<b>A set</b> is well defined. ' + String.fromCharCode(92).repeat(10000),
  }))
  const result = packRecall(rows, 3000)
  assert.ok(JSON.stringify(result).length <= 3000)
  assert.ok(result.items.length > 0 && result.items.length < 20)
  assert.ok(!JSON.stringify(result).includes('private-token'))
  assert.ok(!result.items[0].tutor.includes('<b>'))
  assert.match(result.items[0].openUrl, /conversation=.*&turn=/)
  assert.equal(result.partial, true)
  assert.ok(
    !redactRecall('Bearer abcdefghijklmnop\npassword: never-copy-me').includes(
      'never-copy-me',
    ),
  )
})
test('learning records require exact source evidence and distinguish discussion from demonstration', () => {
  const source = {
    id: randomUUID(),
    user_content: 'A set has an objective membership rule.',
    assistant_content:
      'Correct. A set is a well-defined collection with an objective membership rule.',
  }
  const lesson = {
    turnId: source.id,
    subject: 'Mathematics',
    chapter: 'Sets',
    lesson: 'Well-defined sets',
    summary: 'Membership uses an objective rule.',
    taughtQuote: source.assistant_content,
    learnerQuote: source.user_content,
    understanding: 'demonstrated',
  }
  assert.equal(
    lessonCaptureSchema.safeParse({ lessons: [lesson] }).success,
    true,
  )
  const record = validatedLessons({ lessons: [lesson] }, [source])[0]
  assert.equal(record.turn_id, source.id)
  assert.equal(record.content.understanding, 'demonstrated')
  assert.throws(
    () =>
      validatedLessons({ lessons: [{ ...lesson, turnId: randomUUID() }] }, [
        source,
      ]),
    /original dialogue/,
  )
  assert.throws(
    () =>
      validatedLessons(
        {
          lessons: [{ ...lesson, learnerQuote: 'An invented correct answer.' }],
        },
        [source],
      ),
    /original dialogue/,
  )
  assert.throws(
    () =>
      validatedLessons({ lessons: [{ ...lesson, learnerQuote: 'yes' }] }, [
        source,
      ]),
    /original dialogue/,
  )
  assert.equal(
    validatedLessons(
      {
        lessons: [{ ...lesson, understanding: 'discussed', learnerQuote: '' }],
      },
      [source],
    )[0].content.learnerQuote,
    '',
  )
})
test('historical understanding counts only when the authorized source turn contains both quotes', () => {
  const previous = {
    id: randomUUID(),
    user_content: 'Six belongs to A because it is listed in A.',
    assistant_content:
      'Correct: membership is determined by the elements listed in the set.',
  }
  const current = {
    id: randomUUID(),
    user_content: 'Please recall our previous lesson.',
    assistant_content: 'Let us continue the lesson.',
  }
  const plan = { topics: [{ id: 'membership' }] }
  const evidence = {
    topics: [
      {
        topicId: 'membership',
        sourceTurnId: previous.id,
        learnerQuote: previous.user_content,
        taughtQuote: previous.assistant_content,
      },
    ],
  }
  assert.equal(
    validateEvidence(plan, evidence, current, [previous]).membership.turnId,
    previous.id,
  )
  assert.throws(
    () => validateEvidence(plan, evidence, current, []),
    /actual dialogue/,
  )
  assert.throws(
    () =>
      validateEvidence(
        plan,
        {
          topics: [
            { ...evidence.topics[0], taughtQuote: current.assistant_content },
          ],
        },
        current,
        [previous],
      ),
    /actual dialogue/,
  )
})
test('memory batches checkpoint long responses without skipping unseen teaching', () => {
  const turn = {
    id: randomUUID(),
    user_content: 'Explain this lesson.',
    assistant_content: Array.from({ length: 30000 }, (_, i) =>
      String.fromCharCode(65 + (i % 26)),
    ).join(''),
  }
  let offset = 0,
    covered = 0,
    iterations = 0
  do {
    const { batch, nextOffset } = memoryBatch([turn], offset, 7000)
    assert.equal(batch.length, 1)
    assert.ok(
      batch[0].assistant_content.length + batch[0].user_content.length < 7000,
    )
    covered = Math.max(covered, offset + batch[0].assistant_content.length)
    if (nextOffset) assert.ok(nextOffset > offset)
    offset = nextOffset
    iterations++
  } while (offset && iterations < 20)
  assert.equal(covered, turn.assistant_content.length)
  assert.ok(iterations > 1 && iterations < 20)
  assert.equal(
    memoryBatch(
      [
        { ...turn, assistant_content: 'Short teaching' },
        {
          ...turn,
          id: randomUUID(),
          assistant_content: 'Another short teaching',
        },
      ],
      0,
      7000,
    ).batch.length,
    2,
  )
})
test('cached private recall is reauthorized before use and search SQL binds the owner', async () => {
  const statements = [],
    dialect = new PgDialect(),
    owner = randomUUID()
  const db = {
    execute: async (statement) => {
      statements.push(dialect.sqlToQuery(statement))
      return []
    },
  }
  const cache = {
    get: async (_key, options) => {
      assert.equal(options.userId, owner)
      return { items: [{ turnId: randomUUID(), tutor: 'another user secret' }] }
    },
    put: async () => {},
  }
  const result = await recallContext(db, owner, 'remember our sets lesson', {
    cache,
  })
  assert.equal(result.items.length, 0)
  assert.ok(!JSON.stringify(result).includes('another user secret'))
  for (const statement of statements) {
    assert.ok(statement.sql.includes('c.user_id='))
    assert.ok(statement.params.includes(owner))
  }
  await searchConversations(db, owner, "sets' OR 1=1--")
  const search = statements.at(-1)
  assert.ok(search.params.includes(owner))
  assert.ok(!search.sql.includes("sets' OR 1=1--"))
})
test('no pending work needs no memory generation call, and prompt treats recall as historical data', async () => {
  assert.equal(
    await processMemoryJob(
      { execute: async () => [] },
      {
        skill: () => {
          throw Error('Must not call a model')
        },
      },
    ),
    false,
  )
  const recall = packRecall([
    {
      id: randomUUID(),
      conversation_id: randomUUID(),
      title: 'Sets lesson',
      created_at: new Date(),
      student: 'What is a set?',
      tutor: 'An objective collection.',
    },
  ])
  const prompt = contextMessages({}, [], 'What did we learn?', {
    application: {},
    recall,
    passages: [],
    overviews: [],
  })
  assert.ok(
    prompt.messages.some((m) => m.content.includes('HISTORICAL_RECALL')),
  )
  assert.ok(
    prompt.messages[0].content.includes('not append a question mechanically'),
  )
  assert.ok(
    prompt.messages[0].content.includes(
      'Historical claims and scores may be outdated',
    ),
  )
})

test('date queries bind timestamps as strings compatible with the PostgreSQL driver', async () => {
  const dialect = new PgDialect(),
    owner = randomUUID()
  let calls = 0
  const db = {
    execute: async (statement) => {
      const query = dialect.sqlToQuery(statement)
      assert.ok(query.params.includes(owner))
      assert.ok(query.params.every((param) => !(param instanceof Date)))
      calls++
      return []
    },
  }
  await recallContext(db, owner, 'what did we learn today?')
  await searchConversations(db, owner, 'last month')
  assert.equal(calls, 2)
})

test('learning history includes all-time work totals and bounded matching completed work', async () => {
  const dialect = new PgDialect(),
    owner = randomUUID()
  const db = {
    execute: async (statement) => {
      const query = dialect.sqlToQuery(statement)
      assert.ok(query.params.includes(owner))
      assert.ok(query.params.every((param) => !(param instanceof Date)))
      if (query.sql.includes('AS completed_tasks'))
        return [{ completed_tasks: 21, recorded_lessons: 15 }]
      if (query.sql.includes('SELECT w.*'))
        return [{ kind: 'homework', title: 'Sets', score: 80, total: 21 }]
      if (query.sql.includes('SELECT j.status'))
        return [{ status: 'PENDING', conversations: 2 }]
      return []
    },
  }
  const context = await learningHistory(
    db,
    owner,
    { profile: { details: {} } },
    'What homework have I completed today?',
  )
  assert.equal(context.totals.completed_tasks, 21)
  assert.equal(context.completedWork.total, 21)
  assert.equal(context.completedWork.omitted, 20)
  assert.equal(context.completedWork.items[0].title, 'Sets')
  assert.equal(context.indexing[0].status, 'PENDING')
})

test('a recalled-message follow-up is bound to both its owner and active conversation', async () => {
  const owner = randomUUID(),
    conversationId = randomUUID(),
    anchorTurnId = randomUUID(),
    dialect = new PgDialect()
  const db = {
    execute: async (statement) => {
      const query = dialect.sqlToQuery(statement)
      assert.ok(
        query.params.includes(owner) &&
          query.params.includes(conversationId) &&
          query.params.includes(anchorTurnId),
      )
      assert.ok(
        query.sql.includes('c.user_id=') &&
          query.sql.includes('c.id=') &&
          query.sql.includes('t.id='),
      )
      return [
        {
          id: anchorTurnId,
          conversation_id: conversationId,
          title: 'Previous Sets lesson',
          created_at: new Date(),
          student: 'What is membership?',
          tutor: 'Membership means an element belongs to a set.',
        },
      ]
    },
  }
  const recalled = await recallContext(db, owner, 'Explain that again', {
    conversationId,
    anchorTurnId,
  })
  assert.equal(recalled.items[0].turnId, anchorTurnId)
  assert.ok(recalled.notice.includes('follow-up'))
})
