import { randomUUID } from 'node:crypto'
import { sql } from 'drizzle-orm'
import { fail } from '../http/validation.js'
import { seal } from '../assistant/secrets.js'
import { levels } from './catalog.js'

const isoDate = (value) => value ? new Date(value).toISOString() : null

export async function codingTutorContext(db, owner) {
  const rows =
    await db.execute(sql`SELECT c.public_problem->>'title' AS title,c.level,c.ends_at,
    coalesce(p.solved,false) AS solved,p.best_score,p.submissions FROM coding_challenges c
    LEFT JOIN coding_progress p ON p.user_id=c.user_id AND p.challenge_id=c.id
    WHERE c.user_id=${owner} AND c.starts_at<=now() AND c.ends_at>now() ORDER BY c.level,c.family`)
  return {
    nextRelease: isoDate(rows[0]?.ends_at),
    active: rows.map((row) => ({
      title: row.title,
      difficulty: levels[row.level],
      solved: row.solved,
      bestScore: row.submissions > 0 ? row.best_score : null,
    })),
  }
}

export async function codingOverview(db, owner) {
  const [active, totals, schedules, pending] = await Promise.all([
    db.execute(sql`SELECT c.id,c.level,c.public_problem,c.ends_at,p.solved,p.best_score,p.runs,p.submissions,
      (SELECT a.id FROM coding_attempts a WHERE a.user_id=c.user_id AND a.challenge_id=c.id ORDER BY a.created_at DESC LIMIT 1) AS last_attempt
      FROM coding_challenges c LEFT JOIN coding_progress p ON c.id=p.challenge_id AND c.user_id=p.user_id
      WHERE c.user_id=${owner} AND c.starts_at<=now() AND c.ends_at>now() ORDER BY c.level,c.family`),
    db.execute(sql`SELECT count(*)::int AS attempted,count(*) FILTER(WHERE solved)::int AS solved,
      coalesce(sum(submissions),0)::int AS submissions,
      round(avg(best_time_points) FILTER (WHERE submissions>0)*100/15)::int AS "timeEfficiency",
      round(avg(best_space_points) FILTER (WHERE submissions>0)*100/15)::int AS "spaceEfficiency" FROM coding_progress WHERE user_id=${owner}`),
    db.execute(
      sql`SELECT next_due,published FROM coding_schedules WHERE user_id=${owner}`,
    ),
    db.execute(
      sql`SELECT id,challenge_id,mode FROM coding_attempts WHERE user_id=${owner} AND state IN ('queued','working') LIMIT 1`,
    ),
  ])
  return {
    nextRelease: isoDate(
      active[0]?.ends_at ||
      (schedules[0]?.published ? schedules[0].next_due : null)),
    items: active.map((row) => ({
      ...row.public_problem,
      id: row.id,
      difficulty: levels[row.level],
      solved: !!row.solved,
      status: row.solved
        ? 'Solved'
        : row.runs || row.submissions
          ? 'Attempted'
          : '',
      bestScore: row.submissions > 0 ? row.best_score : null,
      lastAttemptId: row.last_attempt,
    })),
    metrics: totals[0],
    pending: pending[0] || null,
  }
}
export async function publicChallenge(db, owner, id) {
  const [row] =
    await db.execute(sql`SELECT public_problem FROM coding_challenges WHERE user_id=${owner} AND id=${id}
    AND starts_at<=now() AND ends_at>now()`)
  if (!row) fail('This challenge is unavailable or its week has ended.', 404)
  return row.public_problem
}

export async function earlierProgress(db, owner, before) {
  const cursor = before
    ? sql`AND (c.starts_at,c.level,c.family) < (SELECT starts_at,level,family FROM coding_challenges WHERE user_id=${owner} AND id=${before})`
    : sql``
  const rows =
    await db.execute(sql`SELECT c.id,c.level,c.public_problem->>'title' AS title,c.ends_at AS "weekEnded",
    p.solved,p.runs,p.submissions,p.best_score AS "bestScore" FROM coding_challenges c
    JOIN coding_progress p ON p.user_id=c.user_id AND p.challenge_id=c.id
    WHERE c.user_id=${owner} AND c.ends_at<=now() ${cursor}
    ORDER BY c.starts_at DESC,c.level DESC,c.family DESC LIMIT 21`)
  const items = rows
    .slice(0, 20)
    .map(({ level, ...row }) => ({ ...row, difficulty: levels[level] }))
  return { items, next: rows.length > 20 ? items.at(-1).id : null }
}
export async function enqueueAttempt(db, owner, id, input) {
  return db.transaction(async (tx) => {
    await tx.execute(
      sql`SELECT pg_advisory_xact_lock(hashtextextended(${owner},29))`,
    )
    const [prior] = await tx.execute(
      sql`SELECT id,challenge_id,mode FROM coding_attempts WHERE user_id=${owner} AND request_id=${input.requestId}`,
    )
    if (prior) {
      if (prior.challenge_id !== id || prior.mode !== input.mode)
        fail('This request belongs to a different attempt.', 409)
      return { id: prior.id }
    }
    await publicChallenge(tx, owner, id)
    const [busy] = await tx.execute(
      sql`SELECT id FROM coding_attempts WHERE user_id=${owner} AND state IN ('queued','working')`,
    )
    if (busy) fail('Your previous submission is still being judged.', 409)
    const attempt = randomUUID()
    await tx.execute(sql`INSERT INTO coding_attempts(id,user_id,challenge_id,request_id,mode,language,source_cipher)
      VALUES(${attempt},${owner},${id},${input.requestId},${input.mode},${input.language},${seal(input.code, owner, 'coding-source:' + attempt)})`)
    return { id: attempt }
  })
}
export async function attemptView(db, owner, id) {
  const [row] = await db.execute(
    sql`SELECT id,challenge_id AS "challengeId",state,mode,language,result FROM coding_attempts WHERE id=${id} AND user_id=${owner}`,
  )
  if (!row) fail('Attempt not found.', 404)
  return row
}
