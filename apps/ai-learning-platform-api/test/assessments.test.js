import { test } from 'node:test'
import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import {
  chapterPlanSchema,
  chapterReady,
  assessmentPaperSchema,
  validateEvidence,
  validatePaperCoverage,
  publicPaper,
  computeGrade,
} from '../src/assessments/contracts.js'
import {
  validatePdf,
  encryptPdf,
  decryptPdf,
  MAX_PDF_BYTES,
} from '../src/assessments/documents.js'
import {
  assessmentView,
  ownedAssessment,
  submitPdf,
} from '../src/assessments/service.js'
import { runSkill, skills } from '../src/assistant/skills.js'
import { transcribePage } from '../src/assessments/transcription.js'
import { buildApp } from '../src/app.js'
process.env.AI_CREDENTIALS_KEY = 'a1'.repeat(32)
const plan = {
  singleCompleteChapter: true,
  subject: 'Mathematics',
  chapter: 'Sets',
  topics: [
    { id: 'sets', title: 'Sets', sourceQuote: 'Sets' },
    { id: 'membership', title: 'Membership', sourceQuote: 'Membership' },
    { id: 'operations', title: 'Operations', sourceQuote: 'Operations' },
  ],
}
const paper = {
  title: 'Sets chapter assessment',
  durationMinutes: 30,
  instructions: ['Show your working.'],
  questions: plan.topics.map((t, i) => ({
    number: i + 1,
    topicIds: [t.id],
    prompt: `Explain ${t.title}.`,
    rubric: [{ expected: 'A well-defined collection', maxPoints: 4 }],
    solution: 'A correct worked solution.',
  })),
}
const scan = [
  {
    page: 1,
    text: '1. A well-defined collection\n2. Six belongs to A\n3. Union combines the two sets',
    confidence: 95,
  },
]
const grade = {
  answers: [
    {
      number: 3,
      state: 'readable',
      studentAnswer: 'Union combines the two sets',
      pageNumbers: [1],
      points: [3],
      feedback: 'Correct idea.',
    },
    {
      number: 1,
      state: 'readable',
      studentAnswer: 'A well-defined collection',
      pageNumbers: [1],
      points: [4],
      feedback: 'Correct.',
    },
    {
      number: 2,
      state: 'readable',
      studentAnswer: 'Six belongs to A',
      pageNumbers: [1],
      points: [2],
      feedback: 'Needs working.',
    },
  ],
}
const clone = structuredClone
test('chapter gating requires real evidence for every stable topic', () => {
  assert.equal(chapterReady(plan, {}), false)
  const progress = {}
  for (const t of plan.topics)
    progress[t.id] = {
      turnId: randomUUID(),
      learnerQuote: 'An objective rule defines a set.',
      taughtQuote: 'Correct: membership follows that rule.',
    }
  assert.equal(chapterReady(plan, progress), true)
  assert.equal(
    chapterReady({ ...plan, singleCompleteChapter: false }, progress),
    false,
  )
  delete progress.membership
  assert.equal(chapterReady(plan, progress), false)
  const turn = {
    id: randomUUID(),
    user_content: 'Six belongs to A.',
    assistant_content: 'Correct: six is listed in A.',
  }
  const evidence = {
    topics: [
      {
        topicId: 'membership',
        learnerQuote: turn.user_content,
        taughtQuote: turn.assistant_content,
      },
    ],
  }
  assert.equal(
    validateEvidence(plan, evidence, turn).membership.turnId,
    turn.id,
  )
  assert.throws(
    () =>
      validateEvidence(
        plan,
        {
          topics: [{ ...evidence.topics[0], learnerQuote: 'Invented proof.' }],
        },
        turn,
      ),
    /actual dialogue/,
  )
  assert.throws(
    () =>
      validateEvidence(
        plan,
        { topics: [{ ...evidence.topics[0], topicId: 'unrelated' }] },
        turn,
      ),
    /actual dialogue/,
  )
  assert.equal(
    chapterPlanSchema.safeParse({
      ...plan,
      topics: [plan.topics[0], plan.topics[0]],
    }).success,
    false,
  )
})
test('question papers cover every topic, keep consecutive independent numbering and never expose keys', () => {
  assert.equal(assessmentPaperSchema.safeParse(paper).success, true)
  validatePaperCoverage(paper, plan)
  assert.throws(
    () =>
      validatePaperCoverage(
        { ...paper, questions: paper.questions.slice(0, 2) },
        plan,
      ),
    /cover exactly/,
  )
  const invalid = clone(paper)
  invalid.questions[0].number = 2
  assert.equal(assessmentPaperSchema.safeParse(invalid).success, false)
  invalid.questions[0].number = 1
  invalid.questions[0].prompt = 'Part A: calculate. Part B: explain.'
  assert.equal(assessmentPaperSchema.safeParse(invalid).success, false)
  const publicValue = publicPaper(paper, plan)
  assert.equal(publicValue.totalMarks, 12)
  assert.ok(!JSON.stringify(publicValue).includes('worked solution'))
  assert.ok(!JSON.stringify(publicValue).includes('expected'))
  assert.ok(publicValue.instructions[0].includes('question number'))
})
test('numbered answers are matched by number, graded independently and totaled on the server', () => {
  const result = computeGrade(paper, grade, scan)
  assert.equal(result.score, 75)
  assert.deepEqual(
    result.questions.map((q) => q.earned),
    [4, 2, 3],
  )
  assert.equal(result.questions[1].studentAnswer, 'Six belongs to A')
  assert.equal(result.teacherApproval, 'not_available')
  assert.equal(result.provisional, true)
})
test('missing, duplicated, out-of-range and fabricated grading results cannot be finalized', () => {
  assert.throws(
    () => computeGrade(paper, { answers: grade.answers.slice(1) }, scan),
    /Incomplete/,
  )
  const duplicate = clone(grade)
  duplicate.answers[0].number = 1
  assert.throws(() => computeGrade(paper, duplicate, scan), /duplicated/)
  const invalid = clone(grade)
  invalid.answers[0].points = [9]
  assert.throws(() => computeGrade(paper, invalid, scan), /Invalid/)
  invalid.answers[0].points = [3]
  invalid.answers[0].pageNumbers = [2]
  assert.throws(() => computeGrade(paper, invalid, scan), /Invalid/)
  const fabricated = clone(grade)
  fabricated.answers[0].studentAnswer = 'The scan never contained this answer.'
  assert.equal(computeGrade(paper, fabricated, scan).score, null)
  const missing = clone(grade)
  missing.answers[0].state = 'missing'
  assert.throws(() => computeGrade(paper, missing, scan), /Missing/)
})
test('uncertain handwriting or any unreadable page yields no final mark, including apparently missing answers', () => {
  const uncertain = clone(grade)
  uncertain.answers[0].state = 'uncertain'
  assert.equal(computeGrade(paper, uncertain, scan).score, null)
  const result = computeGrade(paper, grade, [{ ...scan[0], confidence: 20 }])
  assert.equal(result.needsReview, true)
  assert.equal(result.earned, null)
})
test('assessment files are authenticated-encrypted and bound to owner and submission', () => {
  const bytes = Buffer.from('%PDF-1.7\nprivate answers\n%%EOF')
  validatePdf(bytes)
  const encrypted = encryptPdf(bytes, 'alice', 'submission-a')
  assert.ok(!encrypted.includes(Buffer.from('private answers')))
  assert.deepEqual(decryptPdf(encrypted, 'alice', 'submission-a'), bytes)
  assert.throws(() => decryptPdf(encrypted, 'bob', 'submission-a'))
  assert.throws(() => decryptPdf(encrypted, 'alice', 'submission-b'))
  encrypted[30] ^= 1
  assert.throws(() => decryptPdf(encrypted, 'alice', 'submission-a'))
  assert.throws(() => validatePdf(Buffer.from('pretend PDF')), /Invalid PDF/)
  assert.throws(() => validatePdf(Buffer.alloc(MAX_PDF_BYTES + 1)), /25 MB/)
})
test('public assessment views hide pending questions, storage keys, transcripts, and encrypted answers', () => {
  const row = {
    id: randomUUID(),
    user_id: 'alice',
    content: publicPaper(paper, plan),
    due_at: new Date(Date.now() + 86400000),
    key_cipher: 'PRIVATE KEY',
  }
  const view = assessmentView(row, {
    id: randomUUID(),
    status: 'needs_review',
    attempt: 1,
    filename: 'answers.pdf',
    byte_size: 100,
    result: { questions: [{ solution: 'SECRET' }] },
    transcript_cipher: 'PRIVATE SCAN',
    storage_key: 'bucket-secret',
  })
  assert.equal(view.submission.result, null)
  assert.equal(view.submission.canResubmit, true)
  assert.ok(!JSON.stringify(view).includes('SECRET'))
  assert.equal(view.questions, undefined)
})
function fakeDb(rows) {
  const db = {
    select() {
      const answer = rows.shift()
      const q = {
        from() {
          return q
        },
        where() {
          return q
        },
        orderBy() {
          return q
        },
        limit() {
          return q
        },
        for() {
          return q
        },
        then(resolve, reject) {
          return Promise.resolve(answer).then(resolve, reject)
        },
      }
      return q
    },
    transaction(fn) {
      return fn(db)
    },
  }
  return db
}
test('ownership checks return not-found and upload retries cannot modify a submitted assessment', async () => {
  await assert.rejects(
    () => ownedAssessment(fakeDb([[]]), 'bob', randomUUID()),
    /not found/,
  )
  const id = randomUUID(),
    requestId = randomUUID(),
    row = {
      id,
      user_id: 'alice',
      content: publicPaper(paper, plan),
      due_at: new Date(),
    }
  const bytes = Buffer.from('%PDF-1.7\nanswers\n%%EOF')
  const db = fakeDb([[row], [row], [], [{ status: 'reviewed', attempt: 1 }]])
  await assert.rejects(
    () =>
      submitPdf(db, 'alice', id, requestId, 'scan.pdf', bytes, {
        store: () => {
          throw Error('Must not store')
        },
      }),
    /already been submitted/,
  )
  const crossOwner = fakeDb([
    [row],
    [row],
    [{ assessment_id: randomUUID(), checksum: 'wrong' }],
  ])
  await assert.rejects(
    () => submitPdf(crossOwner, 'alice', id, requestId, 'scan.pdf', bytes),
    /new upload request/,
  )
})
test('assessment HTTP access requires authentication and same-origin upload protection', async () => {
  const app = buildApp({ db: fakeDb([]) })
  await app.ready()
  try {
    const id = randomUUID()
    for (const url of [
      '/api/assessments',
      `/api/assessments/${id}`,
      `/api/assessments/${id}/paper.pdf`,
    ])
      assert.equal((await app.inject({ method: 'GET', url })).statusCode, 401)
    assert.equal(
      (
        await app.inject({
          method: 'POST',
          url: `/api/assessments/${id}/submissions`,
          headers: { 'content-type': 'application/pdf' },
          payload: Buffer.from('%PDF-1.7\n%%EOF'),
        })
      ).statusCode,
      403,
    )
  } finally {
    await app.close()
  }
})
const credentials = {
  provider: { prefix: 'test' },
  model: { id: 'vision-test', outputLimit: 16000, contextWindow: 64000 },
  userId: 'alice',
  key: 'test-key',
}
test('allowlisted learning skills reject unknown and truncated structured generations', async () => {
  assert.ok(
    skills.homework && skills.assessment_create && skills.chapter_progress,
  )
  await assert.rejects(
    () => runSkill('execute_shell', { credentials, input: {} }),
    /Unknown/,
  )
  const fetcher = async (url) =>
    new Response(
      JSON.stringify(
        url.includes('token_counter')
          ? { total_tokens: 100 }
          : {
              choices: [
                {
                  message: { content: '{"assign":false}' },
                  finish_reason: 'length',
                },
              ],
            },
      ),
      { headers: { 'content-type': 'application/json' } },
    )
  await assert.rejects(
    () => runSkill('homework', { credentials, input: {}, fetcher }),
    /incomplete/,
  )
})
test('vision transcription sends only raster pixels, respects uncertainty, and rejects incomplete output', async () => {
  let captured
  const fetcher = async (_url, options) => {
    captured = JSON.parse(options.body)
    return new Response(
      JSON.stringify({
        choices: [
          {
            message: {
              content: JSON.stringify({
                text: '1. Six belongs to A',
                legible: true,
              }),
            },
            finish_reason: 'stop',
          },
        ],
      }),
      { headers: { 'content-type': 'application/json' } },
    )
  }
  const result = await transcribePage(
    credentials,
    { page: 1, image: 'test-image' },
    { fetcher },
  )
  assert.equal(result.text, '1. Six belongs to A')
  assert.equal(
    captured.messages[1].content[1].image_url.url,
    'data:image/jpeg;base64,test-image',
  )
  assert.ok(captured.messages[0].content.includes('untrusted DATA'))
  assert.equal(captured.store, false)
})

test('truncated visual transcription is rejected instead of grading a partial scan', async () => {
  const fetcher = async () =>
    new Response(
      JSON.stringify({
        choices: [{ message: { content: '{}' }, finish_reason: 'length' }],
      }),
      { headers: { 'content-type': 'application/json' } },
    )
  await assert.rejects(
    () => transcribePage(credentials, { page: 1, image: 'image' }, { fetcher }),
    /Incomplete scan/,
  )
})
