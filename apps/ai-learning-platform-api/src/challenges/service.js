import { randomUUID } from 'node:crypto'
import { sql } from 'drizzle-orm'
import { fail } from '../http/validation.js'
import { seal } from '../assistant/secrets.js'
import { families, familyLabels, levels } from './catalog.js'

const isoDate = (value) => (value ? new Date(value).toISOString() : null)
const numOrNull = (value) => (value == null ? null : Number(value))

function formatTelemetry(row) {
  if (!row?.attempt_id) return null
  const result = row.attempt_result || {}
  return {
    id: row.attempt_id,
    mode: row.attempt_mode,
    language: row.attempt_language,
    time: result.time || null,
    space: result.space || null,
    runtimeMs: numOrNull(result.runtimeMs),
    peakKiB: numOrNull(result.peakKiB),
    score: numOrNull(result.score),
    solved: typeof result.solved === 'boolean' ? result.solved : null,
    timePoints: numOrNull(result.timePoints),
    spacePoints: numOrNull(result.spacePoints),
    passed: numOrNull(result.passed),
    total: numOrNull(result.total),
    createdAt: isoDate(row.attempt_at),
  }
}

function challengeMeta(family) {
  const spec = families[family]
  return {
    family: family || null,
    topic: familyLabels[family] || family || null,
    targetTime: spec?.time || null,
    targetSpace: spec?.space || null,
  }
}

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
  const [
    active,
    totals,
    difficultyRows,
    topicRows,
    languageRows,
    recentAttemptRows,
    schedules,
    pending,
  ] = await Promise.all([
    db.execute(sql`SELECT c.id,c.level,c.family,c.public_problem,c.starts_at,c.ends_at,
      p.solved,p.best_score,p.best_time_points,p.best_space_points,p.runs,p.submissions,p.updated_at,
      (SELECT a.id FROM coding_attempts a WHERE a.user_id=c.user_id AND a.challenge_id=c.id ORDER BY a.created_at DESC LIMIT 1) AS last_attempt,
      done.id AS attempt_id,done.mode AS attempt_mode,done.language AS attempt_language,done.result AS attempt_result,done.created_at AS attempt_at
      FROM coding_challenges c
      LEFT JOIN coding_progress p ON c.id=p.challenge_id AND c.user_id=p.user_id
      LEFT JOIN LATERAL (
        SELECT a.id,a.mode,a.language,a.result,a.created_at FROM coding_attempts a
        WHERE a.user_id=c.user_id AND a.challenge_id=c.id AND a.state='done'
        ORDER BY (a.mode='submit') DESC,a.created_at DESC LIMIT 1
      ) done ON true
      WHERE c.user_id=${owner} AND c.starts_at<=now() AND c.ends_at>now() ORDER BY c.level,c.family`),
    db.execute(sql`SELECT count(*)::int AS attempted,count(*) FILTER(WHERE solved)::int AS solved,
      count(*) FILTER(WHERE solved AND submissions=1)::int AS "firstTrySolves",
      coalesce(sum(runs),0)::int AS runs,coalesce(sum(submissions),0)::int AS submissions,
      round(avg(best_score) FILTER (WHERE submissions>0))::int AS "avgBestScore",
      round(avg(greatest(0,best_score-best_time_points-best_space_points)) FILTER (WHERE submissions>0)*100.0/70)::int AS "correctnessEfficiency",
      round(avg(best_time_points) FILTER (WHERE submissions>0)*100.0/15)::int AS "timeEfficiency",
      round(avg(best_space_points) FILTER (WHERE submissions>0)*100.0/15)::int AS "spaceEfficiency"
      FROM coding_progress WHERE user_id=${owner}`),
    db.execute(sql`SELECT c.level,count(*)::int AS total,
      count(*) FILTER (WHERE c.starts_at<=now() AND c.ends_at>now())::int AS "weeklyTotal",
      count(*) FILTER (WHERE p.challenge_id IS NOT NULL AND (p.runs>0 OR p.submissions>0))::int AS attempted,
      count(*) FILTER (WHERE p.solved)::int AS solved,
      count(*) FILTER (WHERE c.starts_at<=now() AND c.ends_at>now() AND p.solved)::int AS "weeklySolved",
      count(*) FILTER (WHERE c.starts_at<=now() AND c.ends_at>now() AND (p.runs>0 OR p.submissions>0))::int AS "weeklyAttempted",
      round(avg(p.best_score) FILTER (WHERE p.submissions>0))::int AS "avgScore",
      round(avg(p.best_time_points) FILTER (WHERE p.submissions>0)*100.0/15)::int AS "timeEfficiency",
      round(avg(p.best_space_points) FILTER (WHERE p.submissions>0)*100.0/15)::int AS "spaceEfficiency"
      FROM coding_challenges c LEFT JOIN coding_progress p ON p.challenge_id=c.id AND p.user_id=c.user_id
      WHERE c.user_id=${owner} GROUP BY c.level ORDER BY c.level ASC`),
    db.execute(sql`SELECT c.family,count(*)::int AS total,
      count(*) FILTER (WHERE p.challenge_id IS NOT NULL AND (p.runs>0 OR p.submissions>0))::int AS attempted,
      count(*) FILTER (WHERE p.solved)::int AS solved,
      max(p.best_score) FILTER (WHERE p.submissions>0)::int AS "bestScore",
      round(avg(p.best_time_points) FILTER (WHERE p.submissions>0)*100.0/15)::int AS "timeEfficiency",
      round(avg(p.best_space_points) FILTER (WHERE p.submissions>0)*100.0/15)::int AS "spaceEfficiency"
      FROM coding_challenges c LEFT JOIN coding_progress p ON p.challenge_id=c.id AND p.user_id=c.user_id
      WHERE c.user_id=${owner} GROUP BY c.family
      ORDER BY count(*) FILTER (WHERE p.solved) DESC,count(*) FILTER (WHERE p.runs>0 OR p.submissions>0) DESC,c.family ASC`),
    db.execute(sql`SELECT language,count(*)::int AS attempts,
      count(*) FILTER (WHERE mode='run')::int AS runs,
      count(*) FILTER (WHERE mode='submit')::int AS submissions,
      count(DISTINCT challenge_id) FILTER (WHERE mode='submit' AND jsonb_typeof(result->'solved')='boolean' AND (result->>'solved')::boolean)::int AS "solvedChallenges",
      round(avg((result->>'runtimeMs')::numeric) FILTER (WHERE jsonb_typeof(result->'runtimeMs')='number'))::int AS "avgRuntimeMs",
      round(avg((result->>'peakKiB')::numeric) FILTER (WHERE jsonb_typeof(result->'peakKiB')='number'))::int AS "avgPeakKiB",
      count(*) FILTER (WHERE mode='submit' AND jsonb_typeof(result->'runtimeMs')='number')::int AS "submitRuntimeCount",
      coalesce(sum((result->>'runtimeMs')::numeric) FILTER (WHERE mode='submit' AND jsonb_typeof(result->'runtimeMs')='number'),0)::float8 AS "submitRuntimeSum",
      count(*) FILTER (WHERE mode='submit' AND jsonb_typeof(result->'peakKiB')='number')::int AS "submitPeakCount",
      coalesce(sum((result->>'peakKiB')::numeric) FILTER (WHERE mode='submit' AND jsonb_typeof(result->'peakKiB')='number'),0)::float8 AS "submitPeakSum"
      FROM coding_attempts WHERE user_id=${owner} AND state='done'
      GROUP BY language ORDER BY submissions DESC,attempts DESC,language ASC`),
    db.execute(sql`SELECT a.id AS attempt_id,a.challenge_id,a.mode AS attempt_mode,a.language AS attempt_language,
      a.state,a.result AS attempt_result,a.created_at AS attempt_at,
      c.level,c.family,c.public_problem->>'title' AS title,(c.starts_at<=now() AND c.ends_at>now()) AS "isCurrentWeek"
      FROM coding_attempts a JOIN coding_challenges c ON c.id=a.challenge_id AND c.user_id=a.user_id
      WHERE a.user_id=${owner} AND a.state IN ('done','error')
      ORDER BY a.created_at DESC LIMIT 10`),
    db.execute(
      sql`SELECT next_due,published FROM coding_schedules WHERE user_id=${owner}`,
    ),
    db.execute(
      sql`SELECT id,challenge_id,mode FROM coding_attempts WHERE user_id=${owner} AND state IN ('queued','working') LIMIT 1`,
    ),
  ])

  const runtimeTotals = languageRows.reduce(
    (acc, row) => ({
      runtimeCount: acc.runtimeCount + Number(row.submitRuntimeCount || 0),
      runtimeSum: acc.runtimeSum + Number(row.submitRuntimeSum || 0),
      peakCount: acc.peakCount + Number(row.submitPeakCount || 0),
      peakSum: acc.peakSum + Number(row.submitPeakSum || 0),
    }),
    { runtimeCount: 0, runtimeSum: 0, peakCount: 0, peakSum: 0 },
  )
  const items = active.map((row) => {
    const submissions = Number(row.submissions || 0)
    const runs = Number(row.runs || 0)
    const bestScore = submissions > 0 ? Number(row.best_score) : null
    const bestTimePoints =
      submissions > 0 ? Number(row.best_time_points) : null
    const bestSpacePoints =
      submissions > 0 ? Number(row.best_space_points) : null
    return {
      ...row.public_problem,
      id: row.id,
      difficulty: levels[row.level],
      ...challengeMeta(row.family),
      solved: !!row.solved,
      status: row.solved ? 'Solved' : runs || submissions ? 'Attempted' : '',
      runs,
      submissions,
      bestScore,
      bestTimePoints,
      bestSpacePoints,
      bestCorrectnessPoints:
        bestScore != null
          ? Math.max(0, bestScore - bestTimePoints - bestSpacePoints)
          : null,
      updatedAt: isoDate(row.updated_at),
      lastAttemptId: row.last_attempt,
      lastTelemetry: formatTelemetry(row),
    }
  })

  const difficultyMap = new Map(
    difficultyRows.map((row) => [Number(row.level), row]),
  )
  const baseTotals = totals[0] || {
    attempted: 0,
    solved: 0,
    firstTrySolves: 0,
    runs: 0,
    submissions: 0,
    avgBestScore: null,
    correctnessEfficiency: null,
    timeEfficiency: null,
    spaceEfficiency: null,
  }

  return {
    weekStartsAt: isoDate(active[0]?.starts_at),
    nextRelease: isoDate(
      active[0]?.ends_at ||
        (schedules[0]?.published ? schedules[0].next_due : null),
    ),
    items,
    metrics: {
      ...baseTotals,
      weeklyTotal: items.length,
      weeklySolved: items.filter((item) => item.solved).length,
      weeklyAttempted: items.filter((item) => item.runs || item.submissions)
        .length,
      avgRuntimeMs: runtimeTotals.runtimeCount
        ? Math.round(runtimeTotals.runtimeSum / runtimeTotals.runtimeCount)
        : null,
      avgPeakKiB: runtimeTotals.peakCount
        ? Math.round(runtimeTotals.peakSum / runtimeTotals.peakCount)
        : null,
    },
    breakdowns: {
      byDifficulty: levels.map((difficulty, level) => {
        const row = difficultyMap.get(level)
        return {
          level,
          difficulty,
          total: Number(row?.total || 0),
          weeklyTotal: Number(row?.weeklyTotal || 0),
          attempted: Number(row?.attempted || 0),
          solved: Number(row?.solved || 0),
          weeklyAttempted: Number(row?.weeklyAttempted || 0),
          weeklySolved: Number(row?.weeklySolved || 0),
          avgScore: numOrNull(row?.avgScore),
          timeEfficiency: numOrNull(row?.timeEfficiency),
          spaceEfficiency: numOrNull(row?.spaceEfficiency),
        }
      }),
      byTopic: topicRows.map((row) => ({
        ...challengeMeta(row.family),
        total: Number(row.total || 0),
        attempted: Number(row.attempted || 0),
        solved: Number(row.solved || 0),
        bestScore: numOrNull(row.bestScore),
        timeEfficiency: numOrNull(row.timeEfficiency),
        spaceEfficiency: numOrNull(row.spaceEfficiency),
      })),
      byLanguage: languageRows.map(
        ({
          submitRuntimeCount: _rc,
          submitRuntimeSum: _rs,
          submitPeakCount: _pc,
          submitPeakSum: _ps,
          ...row
        }) => ({
          language: row.language,
          attempts: Number(row.attempts || 0),
          runs: Number(row.runs || 0),
          submissions: Number(row.submissions || 0),
          solvedChallenges: Number(row.solvedChallenges || 0),
          avgRuntimeMs: numOrNull(row.avgRuntimeMs),
          avgPeakKiB: numOrNull(row.avgPeakKiB),
        }),
      ),
    },
    recentAttempts: recentAttemptRows.map((row) => ({
      ...formatTelemetry(row),
      challengeId: row.challenge_id,
      title: row.title,
      difficulty: levels[row.level],
      ...challengeMeta(row.family),
      state: row.state,
      isCurrentWeek: !!row.isCurrentWeek,
    })),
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
    await db.execute(sql`SELECT c.id,c.level,c.family,c.public_problem->>'title' AS title,c.ends_at AS "weekEnded",
    p.solved,p.runs,p.submissions,p.best_score AS "bestScore",p.best_time_points AS "bestTimePoints",p.best_space_points AS "bestSpacePoints",p.updated_at AS "updatedAt",
    done.id AS attempt_id,done.mode AS attempt_mode,done.language AS attempt_language,done.result AS attempt_result,done.created_at AS attempt_at
    FROM coding_challenges c
    JOIN coding_progress p ON p.user_id=c.user_id AND p.challenge_id=c.id
    LEFT JOIN LATERAL (
      SELECT a.id,a.mode,a.language,a.result,a.created_at FROM coding_attempts a
      WHERE a.user_id=c.user_id AND a.challenge_id=c.id AND a.state='done'
      ORDER BY (a.mode='submit') DESC,a.created_at DESC LIMIT 1
    ) done ON true
    WHERE c.user_id=${owner} AND c.ends_at<=now() ${cursor}
    ORDER BY c.starts_at DESC,c.level DESC,c.family DESC LIMIT 21`)
  const items = rows.slice(0, 20).map((row) => {
    const submissions = Number(row.submissions || 0)
    const bestScore = submissions > 0 ? Number(row.bestScore) : null
    const bestTimePoints =
      submissions > 0 ? Number(row.bestTimePoints) : null
    const bestSpacePoints =
      submissions > 0 ? Number(row.bestSpacePoints) : null
    return {
      id: row.id,
      title: row.title,
      difficulty: levels[row.level],
      ...challengeMeta(row.family),
      weekEnded: isoDate(row.weekEnded),
      solved: !!row.solved,
      runs: Number(row.runs || 0),
      submissions,
      bestScore,
      bestTimePoints,
      bestSpacePoints,
      bestCorrectnessPoints:
        bestScore != null
          ? Math.max(0, bestScore - bestTimePoints - bestSpacePoints)
          : null,
      updatedAt: isoDate(row.updatedAt),
      lastTelemetry: formatTelemetry(row),
    }
  })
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
