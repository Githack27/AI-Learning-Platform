import { randomUUID } from 'node:crypto'
import { sql } from 'drizzle-orm'
import { runCodingSkill } from './model.js'
import { seal } from '../assistant/secrets.js'
import {
  families,
  missingWeeklyFamilies,
  levels,
  makeProblem,
  transforms,
} from './catalog.js'

export function releaseWindow(due, published, now = new Date()) {
  const week = 7 * 86400000,
    anchor = +new Date(due)
  const start = published
    ? anchor + Math.max(0, Math.floor((+now - anchor) / week)) * week
    : +now
  return {
    start: new Date(start).toISOString(),
    end: new Date(start + week).toISOString(),
  }
}

export async function enrollLearners(db) {
  await db.execute(sql`INSERT INTO coding_schedules(user_id)
    SELECT u.id FROM users u WHERE u.is_active AND NOT EXISTS(SELECT 1 FROM coding_schedules s WHERE s.user_id=u.id)
    ORDER BY u.created_at LIMIT 250 ON CONFLICT DO NOTHING`)
}
export async function generateWeekly(db, { signal, fetcher }) {
  const lease = randomUUID()
  const [schedule] =
    await db.execute(sql`UPDATE coding_schedules SET lease_token=${lease},available_at=now()+interval '4 minutes'
    WHERE user_id=(SELECT s.user_id FROM coding_schedules s JOIN users u ON u.id=s.user_id AND u.is_active
      WHERE s.available_at<=now() ORDER BY s.available_at FOR UPDATE OF s SKIP LOCKED LIMIT 1)
      RETURNING *, published AND next_due>now() AS filling`)
  if (!schedule) return false
  const owner = schedule.user_id
  try {
    const recent =
      await db.execute(sql`SELECT c.level,c.family,c.starts_at,c.ends_at=${schedule.next_due} AS same_week,
        c.public_problem->>'title' AS title,p.solved,p.best_score FROM coding_challenges c
      LEFT JOIN coding_progress p ON p.challenge_id=c.id AND p.user_id=c.user_id WHERE c.user_id=${owner}
      ORDER BY c.starts_at DESC,c.level,c.family LIMIT 30`)
    const existing = schedule.filling
      ? recent.filter((row) => row.same_week)
      : []
    const missing = missingWeeklyFamilies(existing, recent)
    const [profile] =
      await db.execute(sql`SELECT lt.name AS category,sc.name AS grade FROM learner_profiles p JOIN learner_types lt ON lt.id=p.learner_type_id
      LEFT JOIN school_learner_details d ON d.learner_profile_id=p.id LEFT JOIN school_classes sc ON sc.id=d.school_class_id WHERE p.user_id=${owner}`)
    const designs = missing.length
      ? (
          await runCodingSkill(db, owner, 'coding_generate', {
            fetcher,
            signal,
            input: {
              profile: profile || {},
              previous: recent.map(({ title, solved, best_score }) => ({
                title,
                solved,
                best_score,
              })),
              transforms: Object.keys(transforms),
              slots: missing.map((family) => ({
                family,
                difficulty: levels[families[family].level],
                exampleRule: families[family].description(3),
              })),
            },
          })
        ).value.challenges
      : []
    const assigned = new Set(designs.map((d) => d.family))
    const titles = [...existing, ...designs].map((d) => d.title.toLowerCase())
    if (
      designs.length !== missing.length ||
      missing.some((id) => !assigned.has(id)) ||
      new Set(titles).size !== titles.length
    )
      throw Error('The generated set did not meet its weekly contract.')
    await db.transaction(async (tx) => {
      const { start, end } = schedule.filling
        ? {
            start:
              existing[0]?.starts_at ||
              new Date(
                +new Date(schedule.next_due) - 7 * 86400000,
              ).toISOString(),
            end: schedule.next_due,
          }
        : releaseWindow(schedule.next_due, schedule.published)
      const claimed =
        await tx.execute(sql`UPDATE coding_schedules SET next_due=${end},available_at=${end},lease_token=null,failures=0,published=true
        WHERE user_id=${owner} AND lease_token=${lease} RETURNING user_id`)
      if (!claimed.length || +new Date(end) <= Date.now()) return
      for (const design of designs) {
        const level = families[design.family].level
        const id = randomUUID(),
          { publicProblem, privateData } = makeProblem(design)
        await tx.execute(sql`INSERT INTO coding_challenges(id,user_id,starts_at,ends_at,level,family,public_problem,private_cipher)
          VALUES(${id},${owner},${start},${end},${level},${design.family},${JSON.stringify(publicProblem)}::jsonb,
          ${seal(JSON.stringify(privateData), owner, 'coding-cases:' + id)})`)
      }
    })
    return true
  } catch (error) {
    const delay = Math.min(1800, 15 * 2 ** Math.min(schedule.failures, 7))
    await db.execute(sql`UPDATE coding_schedules SET failures=failures+1,available_at=now()+make_interval(secs=>${delay}),lease_token=null
      WHERE user_id=${owner} AND lease_token=${lease}`)
    throw error
  }
}
