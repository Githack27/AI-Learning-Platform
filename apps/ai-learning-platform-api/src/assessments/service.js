import { and, eq, desc, sql, getTableColumns } from 'drizzle-orm'
import { createHash } from 'node:crypto'
import {
  assessments,
  assessmentSubmissions,
  assessmentJobs,
  learningChapters,
} from '../db/assessment-schema.js'
import { fail } from '../http/validation.js'
import { seal } from '../assistant/secrets.js'
import { storeOriginal } from '../knowledge/storage.js'
import { validatePdf, encryptPdf, pythonDocument } from './documents.js'
import {
  chapterReady,
  validatePaperCoverage,
  publicPaper,
} from './contracts.js'

export async function ownedAssessment(db, userId, id) {
  const [row] = await db
    .select()
    .from(assessments)
    .where(and(eq(assessments.id, id), eq(assessments.user_id, userId)))
  if (!row) fail('Assessment not found.', 404)
  return row
}
export async function latestSubmission(db, assessmentId) {
  const [row] = await db
    .select()
    .from(assessmentSubmissions)
    .where(eq(assessmentSubmissions.assessment_id, assessmentId))
    .orderBy(desc(assessmentSubmissions.attempt))
    .limit(1)
  return row
}
export function assessmentView(row, submission) {
  const c = row.content
  return {
    id: row.id,
    title: c.title,
    subject: c.subject,
    chapter: c.chapter,
    totalMarks: c.totalMarks,
    durationMinutes: c.durationMinutes,
    dueAt: row.due_at,
    createdAt: row.created_at,
    status: submission
      ? 'submitted'
      : new Date(row.due_at) < new Date()
        ? 'past_due'
        : row.opened_at
          ? 'active'
          : 'new',
    instructions: c.instructions,
    paperUrl: `/api/assessments/${row.id}/paper.pdf`,
    sections: [
      {
        id: 'written',
        title: 'Written',
        description: `${c.questions.length} numbered questions`,
        marks: c.totalMarks,
      },
    ],
    submission: submission
      ? {
          id: submission.id,
          status: submission.status,
          attempt: submission.attempt,
          filename: submission.filename,
          size: submission.byte_size,
          error: submission.error,
          result: submission.status === 'reviewed' ? submission.result : null,
          canResubmit:
            ['failed', 'needs_review'].includes(submission.status) &&
            submission.attempt < 3,
        }
      : null,
    submittedPdf: submission
      ? { name: submission.filename, size: submission.byte_size }
      : null,
    submittedAt: submission?.created_at || null,
  }
}
export async function assessmentList(db, userId) {
  // A bounded list; grades remain durable and available by their owner-bound ID.
  const rows = await db
    .select({ ...getTableColumns(assessments), total: sql`count(*) over()` })
    .from(assessments)
    .where(eq(assessments.user_id, userId))
    .orderBy(desc(assessments.created_at))
    .limit(100)
  const submissions = rows.length
    ? await db.execute(
        sql`SELECT DISTINCT ON (assessment_id) id,assessment_id,status,attempt,filename,byte_size,error,result - 'questions' - 'telemetry' AS result,created_at FROM assessment_submissions WHERE assessment_id IN (SELECT id FROM assessments WHERE user_id=${userId} ORDER BY created_at DESC LIMIT 100) ORDER BY assessment_id,attempt DESC`,
      )
    : []
  return {
    total: Number(rows[0]?.total || 0),
    omitted: Math.max(0, Number(rows[0]?.total || 0) - rows.length),
    items: rows.map((row) =>
      assessmentView(
        row,
        submissions.find((s) => s.assessment_id === row.id),
      ),
    ),
  }
}
export async function createAssessment(tx, chapter, turnId, paper) {
  if (!chapterReady(chapter.plan, chapter.progress))
    throw Error('Chapter learning is incomplete.')
  validatePaperCoverage(paper, chapter.plan)
  const content = publicPaper(paper, chapter.plan)
  const [row] = await tx
    .insert(assessments)
    .values({
      user_id: chapter.user_id,
      chapter_id: chapter.id,
      turn_id: turnId,
      content,
      key_cipher: seal(
        JSON.stringify(paper),
        chapter.user_id,
        'assessment-key:' + chapter.id,
      ),
      due_at: new Date(Date.now() + 7 * 86400000),
    })
    .onConflictDoNothing()
    .returning()
  return row
}
export async function submitPdf(
  db,
  userId,
  id,
  requestId,
  filename,
  bytes,
  { store = storeOriginal } = {},
) {
  validatePdf(bytes)
  const checksum = createHash('sha256').update(bytes).digest('hex')
  // Serialize upload/attempt allocation across tabs and bind retry IDs to one owner/content.
  return db.transaction(async (tx) => {
    await ownedAssessment(tx, userId, id)
    await tx
      .select({ id: assessments.id })
      .from(assessments)
      .where(eq(assessments.id, id))
      .for('update')
    const [existing] = await tx
      .select()
      .from(assessmentSubmissions)
      .where(eq(assessmentSubmissions.id, requestId))
    if (existing) {
      if (existing.assessment_id !== id || existing.checksum !== checksum)
        fail('Use a new upload request ID.', 409)
      return assessmentView(await ownedAssessment(tx, userId, id), existing)
    }
    const previous = await latestSubmission(tx, id)
    if (previous && !['failed', 'needs_review'].includes(previous.status))
      fail('This assessment has already been submitted.', 409)
    const attempt = (previous?.attempt || 0) + 1
    if (attempt > 3)
      fail(
        'The scan retry limit has been reached. Keep your original work for teacher review.',
        409,
      )
    const storageKey = `assessments/${userId}/${id}/${requestId}.encrypted`
    await store(
      storageKey,
      encryptPdf(bytes, userId, requestId),
      'application/octet-stream',
    )
    const [submission] = await tx
      .insert(assessmentSubmissions)
      .values({
        id: requestId,
        assessment_id: id,
        attempt,
        filename,
        byte_size: bytes.length,
        checksum,
        storage_key: storageKey,
      })
      .returning()
    await tx.insert(assessmentJobs).values({ id: requestId, kind: 'GRADE' })
    return assessmentView(await ownedAssessment(tx, userId, id), submission)
  })
}
export async function questionPdf(db, userId, id, options = {}) {
  const row = await ownedAssessment(db, userId, id)
  await db
    .update(assessments)
    .set({ opened_at: sql`coalesce(${assessments.opened_at},now())` })
    .where(eq(assessments.id, id))
  return pythonDocument(
    'paper',
    JSON.stringify({ ...row.content, reference: row.id }),
    options,
  )
}
export async function assessmentContext(db, userId, { id, query = '' } = {}) {
  const list = await assessmentList(db, userId)
  const items = list.items.map((a) => ({
    id: a.id,
    title: a.title,
    subject: a.subject,
    chapter: a.chapter,
    status: a.status,
    reviewStatus: a.submission?.status,
    score: a.submission?.result?.score ?? null,
  }))
  const chapters = await db
    .select({
      total: sql`count(*) over()`,
      id: learningChapters.id,
      plan: learningChapters.plan,
      progress: learningChapters.progress,
    })
    .from(learningChapters)
    .where(eq(learningChapters.user_id, userId))
    .limit(30)
  const state = {
    items,
    total: list.total,
    omitted: list.omitted,
    chapters: {
      total: Number(chapters[0]?.total || 0),
      omitted: Math.max(0, Number(chapters[0]?.total || 0) - chapters.length),
      items: chapters.map((c) => ({
        subject: c.plan.subject,
        chapter: c.plan.chapter,
        topics: c.plan.topics.map((t) => ({
          title: t.title,
          learned: !!c.progress[t.id],
        })),
        complete: chapterReady(c.plan, c.progress),
      })),
    },
  }
  const explicit = query.match(
    /\b[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\b/i,
  )?.[0]
  const selected =
    explicit ||
    id ||
    (/assessment|scanned|exam paper/i.test(query)
      ? items.find((i) => i.reviewStatus === 'reviewed')?.id
      : null)
  if (selected) {
    const found = items.find((i) => i.id === selected)
    if (found) {
      await ownedAssessment(db, userId, selected)
      const s = await latestSubmission(db, selected)
      if (s?.status === 'reviewed') {
        const result = structuredClone(s.result)
        const focused = query.match(/\b(?:question|q)\s*(\d{1,2})\b/i)
        if (focused)
          result.questions = result.questions.filter(
            (q) => q.number === Number(focused[1]),
          )
        const limit = focused
          ? 6000
          : Math.max(
              100,
              Math.floor(7000 / Math.max(1, result.questions.length) / 4),
            )
        const truncatedFields = []
        for (const q of result.questions)
          for (const field of [
            'prompt',
            'studentAnswer',
            'solution',
            'feedback',
          ]) {
            if (q[field]?.length > limit) {
              q[field] = q[field].slice(0, limit)
              truncatedFields.push(`Question ${q.number}: ${field}`)
            }
          }
        delete result.telemetry
        state.review = {
          ...found,
          result,
          ...(truncatedFields.length
            ? {
                truncatedFields,
                notice:
                  'Some review text is clipped to fit the model context. Ask about a specific question number for more detail. Never assume clipped work was absent from the submission.',
              }
            : {}),
          answersAreOcr: true,
        }
      } else
        state.notice =
          'Assessment answers and private solutions are available to the tutor after a legible submission has been reviewed. No pending answer key is supplied.'
    }
  }
  return state
}
