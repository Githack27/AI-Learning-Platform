import { randomUUID } from 'node:crypto'
import { sql } from 'drizzle-orm'
import { providerCredentials } from './settings.js'
import { runSkill } from './skills.js'
import { validatedLessons, redactRecall } from './memory-contracts.js'
import { learningEpisodes } from '../db/memory-schema.js'

export async function enqueueConversationMemory(tx, conversationId) {
  await tx.execute(sql`INSERT INTO conversation_memory_jobs(conversation_id) VALUES(${conversationId})
 ON CONFLICT(conversation_id) DO UPDATE SET status=CASE WHEN conversation_memory_jobs.status='PROCESSING' THEN 'PROCESSING' ELSE 'PENDING' END,
 attempts=CASE WHEN conversation_memory_jobs.status='PROCESSING' THEN conversation_memory_jobs.attempts ELSE 0 END,available_at=now()`)
}
export function memoryBatch(turns, offset, maxChars) {
  const batch = []
  let remaining = maxChars,
    nextOffset = 0
  for (const turn of turns) {
    const student = turn.user_content.slice(
      0,
      Math.min(3000, Math.floor(maxChars / 3)),
    )
    const start = batch.length ? 0 : offset
    const room = remaining - student.length - 300
    if (room < 1000) break
    const rest = turn.assistant_content.slice(start)
    if (batch.length && rest.length > room) break
    const tutor = rest.slice(0, room)
    batch.push({ ...turn, user_content: student, assistant_content: tutor })
    remaining -= student.length + tutor.length + 300
    if (tutor.length < rest.length) {
      nextOffset = start + tutor.length - 150
      break
    }
  }
  return { batch, nextOffset }
}
export async function processMemoryJob(
  db,
  {
    fetcher = fetch,
    signal,
    cache,
    skill = runSkill,
    onFailure = () => {},
  } = {},
) {
  const lease = randomUUID()
  const [job] =
    await db.execute(sql`UPDATE conversation_memory_jobs SET status='PROCESSING',lease_token=${lease},locked_until=now()+interval '4 minutes',attempts=attempts+1
 WHERE conversation_id=(SELECT j.conversation_id FROM conversation_memory_jobs j JOIN chat_conversations c ON c.id=j.conversation_id JOIN users u ON u.id=c.user_id JOIN assistant_settings s ON s.user_id=u.id
 WHERE u.is_active=true AND u.role_code='STUDENT' AND s.selected_model IS NOT NULL AND j.attempts<3 AND j.available_at<=now() AND (j.status='PENDING' OR (j.status='PROCESSING' AND j.locked_until<now()))
 AND NOT EXISTS(SELECT 1 FROM chat_turns p JOIN chat_conversations pc ON pc.id=p.conversation_id WHERE pc.user_id=u.id AND p.status='PENDING' AND p.created_at>now()-interval '11 minutes')
 ORDER BY j.available_at FOR UPDATE OF j SKIP LOCKED LIMIT 1)
 RETURNING *`)
  if (!job) return false
  if (job.through_at instanceof Date)
    job.through_at = job.through_at.toISOString()
  let owner
  try {
    const [conversation] = await db.execute(
      sql`SELECT user_id FROM chat_conversations WHERE id=${job.conversation_id}`,
    )
    if (!conversation) return false
    owner = conversation.user_id
    const credentials = await providerCredentials(db, owner)
    credentials.model = {
      ...credentials.model,
      contextWindow: credentials.model.contextWindow || 8192,
    }
    const turns =
      await db.execute(sql`SELECT id,user_content,assistant_content,usage,created_at FROM chat_turns WHERE conversation_id=${job.conversation_id} AND status='COMPLETE'
   ${job.through_at ? sql`AND (created_at,id)>(${job.through_at}::timestamptz,${job.through_id}::uuid)` : sql``} ORDER BY created_at,id LIMIT 4`)
    const { batch, nextOffset } = memoryBatch(
      turns,
      job.segment_offset || 0,
      Math.max(
        2000,
        Math.min(32000, credentials.model.contextWindow * 0.9) /
          2 ** (job.attempts - 1),
      ),
    )
    let captured = { value: { lessons: [] } }
    if (batch.length)
      captured = await skill('lesson_capture', {
        credentials,
        input: {
          turns: batch.map((t) => ({
            id: t.id,
            student: redactRecall(t.user_content),
            tutor: redactRecall(t.assistant_content),
          })),
          partialTurns: nextOffset > 0,
        },
        fetcher,
        signal,
      })
    const lessons = validatedLessons(captured.value, batch)
    await db.transaction(async (tx) => {
      const [current] = await tx.execute(
        sql`SELECT * FROM conversation_memory_jobs WHERE conversation_id=${job.conversation_id} FOR UPDATE`,
      )
      if (current?.lease_token !== lease || current.status !== 'PROCESSING')
        return
      for (const lesson of lessons)
        await tx
          .insert(learningEpisodes)
          .values({ user_id: owner, ...lesson })
          .onConflictDoNothing()
      const complete = nextOffset ? batch.slice(0, -1) : batch
      const last = complete.at(-1)
      const rawThroughAt = last?.created_at || job.through_at,
        throughAt =
          rawThroughAt instanceof Date
            ? rawThroughAt.toISOString()
            : rawThroughAt,
        throughId = last?.id || job.through_id
      const [remaining] = await tx.execute(
        sql`SELECT 1 FROM chat_turns WHERE conversation_id=${job.conversation_id} AND status='COMPLETE' ${throughAt ? sql`AND (created_at,id)>(${throughAt}::timestamptz,${throughId}::uuid)` : sql``} LIMIT 1`,
      )
      await tx.execute(
        sql`UPDATE conversation_memory_jobs SET through_at=${throughAt},through_id=${throughId},segment_offset=${nextOffset},attempts=0,status=${remaining ? 'PENDING' : 'DONE'},locked_until=null,available_at=now()+interval '3 seconds' WHERE conversation_id=${job.conversation_id}`,
      )
    })
  } catch (error) {
    onFailure({ code: error.cause?.code || error.code || error.name })
    const unavailable = error.statusCode === 409
    await db.execute(
      sql`UPDATE conversation_memory_jobs SET status=${!unavailable && job.attempts >= 3 ? 'FAILED' : 'PENDING'},attempts=${unavailable ? 0 : job.attempts},available_at=now()+interval '2 minutes',locked_until=null WHERE conversation_id=${job.conversation_id} AND lease_token=${lease}`,
    )
  } finally {
    if (owner) await cache?.remove('spend:' + owner)
  }
  return true
}
export function startMemoryWorker(app, db, { fetcher, cache } = {}) {
  let running,
    stopped = false
  const abort = new AbortController()
  const pump = () => {
    if (stopped || running) return
    running = (async () => {
      await db.execute(
        sql`UPDATE conversation_memory_jobs SET status='FAILED' WHERE status='PROCESSING' AND attempts>=3 AND locked_until<now()`,
      )
      return processMemoryJob(db, {
        fetcher,
        cache,
        signal: AbortSignal.any([abort.signal, AbortSignal.timeout(180000)]),
        onFailure: ({ code }) =>
          app.log.warn({ code }, 'Learning memory indexing will retry.'),
      })
    })()
      .catch(() => app.log.warn('Learning memory indexing will retry.'))
      .finally(() => {
        running = null
      })
  }
  const timer = setInterval(pump, 15000)
  timer.unref()
  app.addHook('onReady', async () => pump())
  app.addHook('onClose', async () => {
    stopped = true
    clearInterval(timer)
    abort.abort()
    await running
  })
}
