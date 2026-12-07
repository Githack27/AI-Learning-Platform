import { randomUUID } from 'node:crypto'
import { and, eq, sql, desc, lt } from 'drizzle-orm'
import { homeworkJobs } from '../db/homework-schema.js'
import { chatTurns, chatConversations } from '../db/assistant-schema.js'
import { users } from '../db/schema.js'
import { providerCredentials } from '../assistant/settings.js'
import { runSkill } from '../assistant/skills.js'
import { readProfile, publicUser } from '../auth/profile.js'
import { createAssignment, taskOverview } from './service.js'

export async function processHomeworkJob(
  db,
  { fetcher = fetch, signal, cache, onFailure = () => {} } = {},
) {
  const lease = randomUUID()
  const [job] =
    await db.execute(sql`UPDATE homework_jobs SET status='PROCESSING',attempts=attempts+1,
    locked_until=now()+interval '150 seconds',lease_token=${lease}
    WHERE turn_id=(SELECT turn_id FROM homework_jobs WHERE attempts<3 AND available_at<=now()
      AND (status='PENDING' OR (status='PROCESSING' AND locked_until<now()))
      ORDER BY available_at FOR UPDATE SKIP LOCKED LIMIT 1) RETURNING *`)
  if (!job) return false
  let owner
  try {
    const [source] = await db
      .select({ turn: chatTurns, userId: chatConversations.user_id })
      .from(chatTurns)
      .innerJoin(
        chatConversations,
        eq(chatConversations.id, chatTurns.conversation_id),
      )
      .where(eq(chatTurns.id, job.turn_id))
    if (!source || source.turn.status !== 'COMPLETE')
      throw Error('Source turn unavailable')
    owner = source.userId
    const [user] = await db
      .select(publicUser)
      .from(users)
      .where(and(eq(users.id, owner), eq(users.is_active, true)))
    if (!user) throw Error('Account unavailable')
    const overview = await taskOverview(db, owner)
    let decision = { assign: false },
      result
    if (
      user.role_code === 'STUDENT' &&
      overview.stats.pending < 3 &&
      !overview.items.some(
        (t) => new Date(t.assignedAt) > new Date(Date.now() - 12 * 3600000),
      )
    ) {
      const credentials = await providerCredentials(db, owner)
      const profile = await readProfile(db, user)
      const history = await db
        .select({
          student: chatTurns.user_content,
          tutor: chatTurns.assistant_content,
        })
        .from(chatTurns)
        .where(
          and(
            eq(chatTurns.conversation_id, source.turn.conversation_id),
            eq(chatTurns.status, 'COMPLETE'),
            lt(chatTurns.created_at, source.turn.created_at),
          ),
        )
        .orderBy(desc(chatTurns.created_at))
        .limit(2)
      const planned = await runSkill('homework', {
        credentials,
        input: {
          learner: {
            type: profile.profile.learner_type_name,
            details: profile.profile.details,
          },
          latestTeaching: source.turn.assistant_content.slice(0, 8000),
          latestQuestion: source.turn.user_content.slice(0, 2000),
          recentDialogue: history.reverse().map((t) => ({
            student: t.student.slice(0, 500),
            tutor: t.tutor.slice(0, 1200),
          })),
          homework: [
            ...new Map(
              [...overview.pendingItems, ...overview.items].map((t) => [
                t.id,
                t,
              ]),
            ).values(),
          ].map((t) => ({
            title: t.title,
            subject: t.subject,
            chapter: t.chapter,
            status: t.status,
            score: t.score,
            feedback: t.feedback,
          })),
        },
        fetcher,
        signal,
      })
      decision = planned.value
      result = planned.telemetry
    }
    await db.transaction(async (tx) => {
      const [current] = await tx
        .select()
        .from(homeworkJobs)
        .where(eq(homeworkJobs.turn_id, job.turn_id))
        .for('update')
      if (current.lease_token !== lease || current.status !== 'PROCESSING')
        return
      const task = decision.assign
        ? await createAssignment(tx, owner, job.turn_id, decision.task)
        : null
      const [turn] = await tx
        .select()
        .from(chatTurns)
        .where(eq(chatTurns.id, job.turn_id))
        .for('update')
      await tx
        .update(chatTurns)
        .set({
          assistant_content: task
            ? turn.assistant_content +
              `\n\n**Homework assigned:** ${decision.task.title}. Open **Tasks** to complete it within 24 hours.`
            : turn.assistant_content,
          usage: {
            ...turn.usage,
            homeworkEvaluation: {
              status: 'done',
              ...(task ? { taskId: task.id } : {}),
            },
            ...(result
              ? {
                  homeworkPlanning: {
                    source: 'litellm',
                    model: result.model,
                    usage: result.usage,
                    cost: result.cost,
                  },
                }
              : {}),
          },
        })
        .where(eq(chatTurns.id, job.turn_id))
      await tx
        .update(homeworkJobs)
        .set({ status: 'DONE', locked_until: null })
        .where(eq(homeworkJobs.turn_id, job.turn_id))
    })
  } catch (error) {
    onFailure({
      code: error.cause?.code || error.code || error.name,
      query: error.query,
    })
    // Never log raw generation output: it contains the private answer key.
    const terminal = job.attempts >= 3
    await db
      .update(homeworkJobs)
      .set({
        status: terminal ? 'FAILED' : 'PENDING',
        locked_until: null,
        available_at: new Date(Date.now() + job.attempts * 30000),
      })
      .where(
        and(
          eq(homeworkJobs.turn_id, job.turn_id),
          eq(homeworkJobs.lease_token, lease),
        ),
      )
    if (terminal)
      await db.execute(
        sql`UPDATE chat_turns SET usage=jsonb_set(coalesce(usage,'{}'::jsonb),'{homeworkEvaluation}','{"status":"unavailable"}'::jsonb) WHERE id=${job.turn_id}`,
      )
  } finally {
    if (owner) await cache?.remove('spend:' + owner)
  }
  return true
}
export function startHomeworkWorker(app, db, { fetcher = fetch, cache } = {}) {
  let running,
    stopped = false,
    lastRecovery = 0
  const abort = new AbortController()
  const pump = () => {
    if (stopped || running) return
    running = (async () => {
      if (Date.now() - lastRecovery > 60000) {
        lastRecovery = Date.now()
        await db.execute(
          sql`UPDATE homework SET status='draft',version=version+1 WHERE status='grading' AND grading_started_at<now()-interval '120 seconds'`,
        )
        await db.execute(
          sql`WITH expired AS (UPDATE homework_jobs SET status='FAILED' WHERE status='PROCESSING' AND attempts>=3 AND locked_until<now() RETURNING turn_id) UPDATE chat_turns SET usage=jsonb_set(coalesce(usage,'{}'::jsonb),'{homeworkEvaluation}','{"status":"unavailable"}'::jsonb) WHERE id IN (SELECT turn_id FROM expired)`,
        )
      }
      await processHomeworkJob(db, {
        fetcher,
        cache,
        onFailure: ({ code }) =>
          app.log.warn({ code }, 'Homework decision will retry.'),
        signal: AbortSignal.any([abort.signal, AbortSignal.timeout(90000)]),
      })
    })()
      .catch(() => app.log.warn('Homework processing will retry.'))
      .finally(() => {
        running = null
      })
  }
  const timer = setInterval(pump, 3000)
  timer.unref()
  app.addHook('onReady', async () => pump())
  app.addHook('onClose', async () => {
    stopped = true
    clearInterval(timer)
    abort.abort()
    await running
  })
}
