import { and, eq, desc, lte, sql } from 'drizzle-orm'
import { dailyPuzzles, puzzleProgress } from '../db/puzzle-schema.js'
import { fail } from '../http/validation.js'
import { puzzleForDay } from './catalog.js'

export function puzzleDay(now = new Date()) {
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Asia/Kolkata',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(now)
  return ['year', 'month', 'day']
    .map((type) => parts.find((p) => p.type === type).value)
    .join('-')
}
export const nextPuzzleAt = (day) =>
  new Date(Date.parse(day + 'T00:00:00+05:30') + 86400000).toISOString()
export const normalizeAnswer = (value) =>
  value
    .normalize('NFKC')
    .toLocaleLowerCase('en-IN')
    .trim()
    .replace(/\s+/g, ' ')
    .replace(/[.!?]+$/, '')
const score = (progress) =>
  progress?.status === 'SOLVED'
    ? Math.max(0, 100 - (progress.attempts - 1) * 20 - progress.hints_used * 10)
    : 0

async function dailyRecord(db, day, cache) {
  const key = 'daily-puzzle:' + day
  const cached = await cache?.get(key)
  if (cached) return cached
  let [record] = await db
    .select()
    .from(dailyPuzzles)
    .where(eq(dailyPuzzles.day, day))
    .limit(1)
  if (!record) {
    // The first reader freezes today's content. Concurrent readers reuse the same row.
    await db
      .insert(dailyPuzzles)
      .values({ day, content: puzzleForDay(day) })
      .onConflictDoNothing()
    ;[record] = await db
      .select()
      .from(dailyPuzzles)
      .where(eq(dailyPuzzles.day, day))
      .limit(1)
  }
  await cache?.put(key, record, 3600)
  return record
}

function progressView(content, row) {
  const status = row?.status || 'IN_PROGRESS',
    finished = status !== 'IN_PROGRESS'
  return {
    status,
    attempts: row?.attempts || 0,
    attemptsRemaining: 3 - (row?.attempts || 0),
    submittedAnswer: row?.last_answer || '',
    hintsUsed: row?.hints_used || 0,
    hints: content.hints.slice(0, row?.hints_used || 0),
    totalHints: content.hints.length,
    score: score(row),
    ...(finished
      ? {
          result: {
            answer: content.answerLabel,
            explanation: content.explanation,
          },
        }
      : {}),
  }
}

async function statistics(db, userId, day, progress) {
  const [row] = await db.execute(sql`
    WITH solved AS (
      SELECT day FROM daily_puzzle_progress WHERE user_id = ${userId} AND status = 'SOLVED' AND day <= ${day}::date
    ), ordered AS (
      SELECT day, day - (row_number() OVER (ORDER BY day))::int AS bucket FROM solved
    ), runs AS (
      SELECT count(*) AS length, max(day) AS end_day FROM ordered GROUP BY bucket
    )
    SELECT (SELECT count(*) FROM solved) AS solved,
      (SELECT count(*) FROM daily_puzzle_progress WHERE user_id = ${userId} AND status <> 'IN_PROGRESS' AND day <= ${day}::date) AS completed,
      coalesce(max(length), 0) AS best_streak,
      coalesce(max(length) FILTER (WHERE end_day >= ${day}::date - 1), 0) AS current_streak
    FROM runs`)
  const recent = await db
    .select({
      day: puzzleProgress.day,
      status: puzzleProgress.status,
      attempts: puzzleProgress.attempts,
      hints_used: puzzleProgress.hints_used,
      title: sql`${dailyPuzzles.content}->>'title'`,
      category: sql`${dailyPuzzles.content}->>'category'`,
    })
    .from(puzzleProgress)
    .innerJoin(dailyPuzzles, eq(dailyPuzzles.day, puzzleProgress.day))
    .where(
      and(eq(puzzleProgress.user_id, userId), lte(puzzleProgress.day, day)),
    )
    .orderBy(desc(puzzleProgress.day))
    .limit(7)
  return {
    stats: {
      solved: Number(row.solved),
      completed: Number(row.completed),
      bestStreak: Number(row.best_streak),
      currentStreak:
        progress && ['REVEALED', 'EXHAUSTED'].includes(progress.status)
          ? 0
          : Number(row.current_streak),
    },
    recent: recent.map(({ hints_used, ...entry }) => ({
      ...entry,
      score: score({ ...entry, hints_used }),
    })),
  }
}

export async function dailyPuzzleState(
  db,
  userId,
  { now = new Date(), cache } = {},
) {
  const day = puzzleDay(now),
    record = await dailyRecord(db, day, cache)
  const [progress] = await db
    .select()
    .from(puzzleProgress)
    .where(and(eq(puzzleProgress.user_id, userId), eq(puzzleProgress.day, day)))
    .limit(1)
  const { title, question, category, difficulty, kind, options } =
    record.content
  return {
    day,
    resetsAt: nextPuzzleAt(day),
    puzzle: { title, question, category, difficulty, kind, options },
    progress: progressView(record.content, progress),
    ...(await statistics(db, userId, day, progress)),
  }
}

export async function puzzleAction(
  db,
  userId,
  kind,
  input,
  { now = new Date(), cache } = {},
) {
  const day = puzzleDay(now)
  if (input.day !== day)
    fail(
      'A new daily puzzle is available. Load today’s challenge to continue.',
      409,
      'dayExpired',
    )
  const { content } = await dailyRecord(db, day, cache)
  const answer = kind === 'answer' ? normalizeAnswer(input.answer) : null
  if (kind === 'answer' && !answer)
    fail('Enter an answer before submitting.', 400)
  if (
    kind === 'answer' &&
    content.kind === 'choice' &&
    !content.options.some((option) => option.value === answer)
  )
    fail('Choose one of the available answers.', 400)
  await db.transaction(async (tx) => {
    await tx
      .insert(puzzleProgress)
      .values({ user_id: userId, day })
      .onConflictDoNothing()
    const [progress] = await tx
      .select()
      .from(puzzleProgress)
      .where(
        and(eq(puzzleProgress.user_id, userId), eq(puzzleProgress.day, day)),
      )
      .for('update')
    const previous = progress.actions.find(
      (action) => action.id === input.requestId,
    )
    if (previous) {
      if (previous.kind !== kind || previous.answer !== answer)
        fail('Use a new request ID for a different action.', 409)
      return
    }
    if (progress.status !== 'IN_PROGRESS') return
    const changes = {
      actions: [...progress.actions, { id: input.requestId, kind, answer }],
    }
    if (kind === 'hint') {
      if (progress.hints_used >= content.hints.length)
        fail('All hints have been shown.', 409)
      changes.hints_used = progress.hints_used + 1
    } else if (kind === 'reveal') changes.status = 'REVEALED'
    else {
      if (
        progress.actions.some(
          (action) => action.kind === 'answer' && action.answer === answer,
        )
      )
        fail('You already tried that answer. Try a different one.', 400)
      changes.last_answer = input.answer.trim()
      changes.attempts = progress.attempts + 1
      if (content.answers.some((value) => normalizeAnswer(value) === answer))
        changes.status = 'SOLVED'
      else if (changes.attempts >= 3) changes.status = 'EXHAUSTED'
    }
    if (changes.status) changes.completed_at = now
    await tx
      .update(puzzleProgress)
      .set(changes)
      .where(
        and(eq(puzzleProgress.user_id, userId), eq(puzzleProgress.day, day)),
      )
  })
  return dailyPuzzleState(db, userId, { now, cache })
}
