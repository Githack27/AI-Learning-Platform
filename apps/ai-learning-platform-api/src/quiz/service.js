import {
  randomUUID,
  randomBytes,
  createHash,
  timingSafeEqual,
} from 'node:crypto'
import { sql } from 'drizzle-orm'
import { z } from 'zod'
import { fail } from '../http/validation.js'
import { unseal } from '../assistant/secrets.js'
import { publicPaper, gradePaper } from './paper.js'
export const LEASE_MS = 20000
export const answerInput = z
  .object({
    seq: z.number().int().min(1).max(100000),
    answers: z
      .record(z.uuid(), z.uuid())
      .refine((a) => Object.keys(a).length <= 12),
  })
  .strict()
const digest = (v) => createHash('sha256').update(v).digest('hex')
const paperOf = (quiz) =>
  JSON.parse(unseal(quiz.paper_cipher, quiz.id, 'shared-quiz'))
export function indiaDay(now = new Date()) {
  return new Date(+now + 19800000).toISOString().slice(0, 10)
}
export const indiaMonth = (now = new Date()) =>
  indiaDay(now).slice(0, 7) + '-01'
export const userLock = (tx, userId) =>
  tx.execute(sql`SELECT pg_advisory_xact_lock(hashtextextended(${userId},18))`)
export async function cohort(db, userId) {
  const [row] = await db.execute(
    sql`SELECT d.education_board_id AS board_id,d.school_class_id AS class_id,d.school_group_id AS group_id,c.code AS class_code,g.code AS group_code,d.academic_start_year FROM school_learner_details d JOIN learner_profiles p ON p.id=d.learner_profile_id JOIN school_classes c ON c.id=d.school_class_id LEFT JOIN school_groups g ON g.id=d.school_group_id WHERE p.user_id=${userId}`,
  )
  if (!row) fail('Quizzes are available to school students.', 409)
  row.grade = Number(row.class_code.replace('CLASS_', ''))
  if (!row.grade) fail('Quizzes start from Class 1.', 409)
  if (row.grade >= 11 && !row.group_id)
    fail(
      'Select your required subject group in Profile before opening quizzes.',
      409,
    )
  row.key = [row.board_id, row.class_id, row.group_id || 0].join(':')
  return row
}
// Browsing never creates a quiz. Only an explicitly published monthly event is visible.
export async function currentQuiz(db, userId) {
  const scope = await cohort(db, userId),
    month = indiaMonth()
  const [quiz] = await db.execute(
    sql`SELECT * FROM shared_quizzes WHERE month=${month} AND cohort_key=${scope.key} AND status='PUBLISHED' AND closes_at>now()`,
  )
  const [attempt] = await db.execute(
    sql`SELECT * FROM quiz_attempts WHERE user_id=${userId} AND month=${month} AND voided_at IS NULL`,
  )
  return { quiz, attempt, scope }
}
export const attemptView = (a) =>
  a
    ? {
        id: a.id,
        quizId: a.quiz_id,
        status: a.status,
        points: a.points,
        correct: a.correct,
        deadline: a.deadline,
        finishedAt: a.finished_at,
        reason: a.end_reason,
        publishedAt: a.published_at,
      }
    : null
export async function quizListing(db, userId) {
  await expireAttempts(db, userId)
  const { quiz, attempt } = await currentQuiz(db, userId)
  return {
    quiz: quiz
      ? {
          id: quiz.id,
          title: quiz.title,
          day: quiz.day,
          questions: quiz.question_count,
          durationSeconds: quiz.duration_seconds,
          closesAt: quiz.closes_at,
          maxPoints: quiz.question_count * 10,
          opensAt: quiz.opens_at,
        }
      : null,
    attempt: quiz ? attemptView(attempt) : null,
    cadence: 'monthly',
    serverNow: new Date().toISOString(),
    publicationTargetSeconds: 600,
  }
}
export async function startQuiz(db, userId, id, sessionHash) {
  return db.transaction(async (tx) => {
    await userLock(tx, userId)
    const exam = await tx.execute(sql`SELECT 1 FROM learning_exams WHERE user_id=${userId} AND status='ACTIVE' AND camera_until>now() AND deadline>now()`)
    if (exam.length) fail('Finish your active exam first.', 423)
    const scope = await cohort(tx, userId)
    const [quiz] = await tx.execute(
      sql`SELECT * FROM shared_quizzes WHERE id=${id} AND cohort_key=${scope.key} AND month=${indiaMonth()} AND status='PUBLISHED' AND opens_at<=now()`,
    )
    if (
      !quiz ||
      +new Date(quiz.closes_at) - Date.now() < quiz.duration_seconds * 1000
    )
      fail('This quiz is closed for new attempts.', 409)
    const [previous] = await tx.execute(
      sql`SELECT id FROM quiz_attempts WHERE user_id=${userId} AND month=${indiaMonth()} AND voided_at IS NULL`,
    )
    if (previous)
      fail(
        'You have already started this month’s quiz. It cannot be retaken.',
        409,
      )
    const token = randomBytes(32).toString('base64url'),
      attemptId = randomUUID(),
      now = new Date(),
      deadline = new Date(+now + quiz.duration_seconds * 1000),
      questions = publicPaper(paperOf(quiz))
    await tx.execute(
      sql`INSERT INTO quiz_attempts(id,quiz_id,user_id,day,access_hash,session_hash,question_order,deadline,lease_expires_at) VALUES(${attemptId},${id},${userId},${indiaDay()},${digest(token)},${sessionHash},${JSON.stringify(questions.map((q) => q.id))}::jsonb,${deadline.toISOString()},${new Date(+now + LEASE_MS).toISOString()})`,
    )
    return {
      id: attemptId,
      quizId: id,
      accessToken: token,
      deadline: deadline.toISOString(),
      serverNow: now.toISOString(),
      questions,
    }
  })
}
function verify(a, sessionHash, token) {
  if (
    !a ||
    a.session_hash !== sessionHash ||
    !token ||
    token.length !== 43 ||
    !timingSafeEqual(Buffer.from(a.access_hash), Buffer.from(digest(token)))
  )
    fail('This quiz attempt is unavailable in this tab or session.', 403)
}
function validateAnswers(paper, answers) {
  const allowed = new Map(
    paper.map((q) => [q.id, new Set(q.options.map((o) => o.id))]),
  )
  for (const [id, answer] of Object.entries(answers))
    if (!allowed.get(id)?.has(answer)) fail('Invalid quiz answer.', 400)
}
async function closeAttempt(tx, a, quiz, status, answers, reason) {
  const now = new Date(),
    marks =
      status === 'FORFEITED'
        ? { correct: 0, points: 0 }
        : gradePaper(paperOf(quiz), answers)
  const elapsed = Math.min(
    quiz.duration_seconds * 1000,
    Math.max(0, +now - +new Date(a.started_at)),
  )
  const [saved] = await tx.execute(
    sql`UPDATE quiz_attempts SET status=${status},answers=${JSON.stringify(answers)}::jsonb,points=${marks.points},correct=${marks.correct},elapsed_ms=${elapsed},finished_at=${now.toISOString()},end_reason=${reason} WHERE id=${a.id} RETURNING *`,
  )
  return saved
}
async function expiry(tx, a, quiz) {
  const now = Date.now()
  if (
    +new Date(a.lease_expires_at) <= now &&
    +new Date(a.lease_expires_at) < +new Date(a.deadline)
  )
    return closeAttempt(
      tx,
      a,
      quiz,
      'FORFEITED',
      a.answers,
      'Connection or tab session ended',
    )
  if (+new Date(a.deadline) <= now)
    return closeAttempt(
      tx,
      a,
      quiz,
      'TIMED_OUT',
      a.answers,
      'Time limit reached; saved answers submitted',
    )
  return null
}
export async function updateAttempt(
  db,
  userId,
  id,
  sessionHash,
  token,
  action,
  input,
) {
  return db.transaction(async (tx) => {
    const [a] = await tx.execute(
      sql`SELECT * FROM quiz_attempts WHERE id=${id} AND user_id=${userId} FOR UPDATE`,
    )
    verify(a, sessionHash, token)
    if (a.status !== 'ACTIVE')
      return { attempt: attemptView(a), serverNow: new Date().toISOString() }
    const [quiz] = await tx.execute(
      sql`SELECT * FROM shared_quizzes WHERE id=${a.quiz_id}`,
    )
    const ended = await expiry(tx, a, quiz)
    if (ended)
      return {
        attempt: attemptView(ended),
        serverNow: new Date().toISOString(),
      }
    if (action === 'forfeit')
      return {
        attempt: attemptView(
          await closeAttempt(
            tx,
            a,
            quiz,
            'FORFEITED',
            a.answers,
            'Left quiz screen or switched tabs',
          ),
        ),
      }
    validateAnswers(paperOf(quiz), input.answers)
    if (action === 'submit')
      return {
        attempt: attemptView(
          await closeAttempt(
            tx,
            a,
            quiz,
            'SUBMITTED',
            input.answers,
            'Submitted',
          ),
        ),
      }
    if (input.seq > a.seq)
      await tx.execute(
        sql`UPDATE quiz_attempts SET answers=${JSON.stringify(input.answers)}::jsonb,seq=${input.seq},lease_expires_at=${new Date(Date.now() + LEASE_MS).toISOString()} WHERE id=${id}`,
      )
    return { attempt: attemptView(a), serverNow: new Date().toISOString() }
  })
}
export async function expireAttempts(db, userId) {
  const rows = await db.execute(
    sql`SELECT id,user_id FROM quiz_attempts WHERE status='ACTIVE' AND voided_at IS NULL AND (lease_expires_at<=now() OR deadline<=now()) ${userId ? sql`AND user_id=${userId}` : sql``} LIMIT 100`,
  )
  for (const row of rows)
    await db.transaction(async (tx) => {
      const [a] = await tx.execute(
        sql`SELECT * FROM quiz_attempts WHERE id=${row.id} AND status='ACTIVE' FOR UPDATE SKIP LOCKED`,
      )
      if (!a) return
      const [quiz] = await tx.execute(
        sql`SELECT * FROM shared_quizzes WHERE id=${a.quiz_id}`,
      )
      await expiry(tx, a, quiz)
    })
}
export async function authorizeBoard(db, userId, id) {
  const scope = await cohort(db, userId)
  const [quiz] = await db.execute(
    sql`SELECT id FROM shared_quizzes WHERE id=${id} AND status='PUBLISHED' AND (cohort_key=${scope.key} OR EXISTS(SELECT 1 FROM quiz_attempts WHERE quiz_id=${id} AND user_id=${userId}))`,
  )
  if (!quiz) fail('Quiz not found.', 404)
}
export async function ensureNoActiveQuiz(db, userId) {
  const [active] = await db.execute(
    sql`SELECT id FROM quiz_attempts WHERE user_id=${userId} AND voided_at IS NULL AND status='ACTIVE' AND lease_expires_at>now() AND deadline>now() LIMIT 1`,
  )
  if (active) fail('The assistant is unavailable during an active quiz.', 403)
}
export async function quizOverview(db, userId) {
  const [{ total }] = await db.execute(
    sql`SELECT count(*)::int AS total FROM quiz_attempts WHERE user_id=${userId} AND voided_at IS NULL`,
  )
  const items = await db.execute(
    sql`SELECT q.title,a.day,a.status,a.points,a.correct,q.question_count AS questions,a.finished_at AS "finishedAt",a.published_at AS "publishedAt" FROM quiz_attempts a JOIN shared_quizzes q ON q.id=a.quiz_id WHERE a.user_id=${userId} AND a.voided_at IS NULL ORDER BY a.day DESC LIMIT 8`,
  )
  return {
    items,
    total,
    omitted: Math.max(0, total - items.length),
    notice:
      'Only saved results are supplied. Quiz questions and answer keys are private. A quiz score is not proof of chapter completion.',
  }
}
