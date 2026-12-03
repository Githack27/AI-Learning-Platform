import { EventEmitter } from 'node:events'
import { randomUUID } from 'node:crypto'
import { sql } from 'drizzle-orm'
import { expireAttempts } from './service.js'
export const quizEvents = new EventEmitter()
quizEvents.setMaxListeners(1024)
const pending = new Map(),
  local = new Map()
const key = (id) => 'quiz:ranks:' + id
const ready = (id) => 'quiz:ranks-ready:' + id
const cacheKey = (id) => 'quiz:board:' + id
export const rankingScore = (a) =>
  a.points * 1000000 + 900000 - Math.min(900000, a.elapsed_ms)
async function ensureRanks(db, redis, id, total) {
  if (!redis) return false
  try {
    if (
      (await redis.exists(ready(id))) &&
      (await redis.zcard(key(id))) === total
    )
      return true
    const lock = 'quiz:rebuild:' + id,
      token = randomUUID()
    if (!(await redis.set(lock, token, 'PX', 60000, 'NX'))) return false
    try {
      await redis.del(ready(id), key(id))
      let cursor = '00000000-0000-0000-0000-000000000000'
      for (;;) {
        const rows = await db.execute(
          sql`SELECT user_id,points,elapsed_ms FROM quiz_attempts WHERE quiz_id=${id} AND published_at IS NOT NULL AND voided_at IS NULL AND user_id>${cursor}::uuid ORDER BY user_id LIMIT 1000`,
        )
        if (rows.length)
          await redis.zadd(
            key(id),
            ...rows.flatMap((row) => [rankingScore(row), row.user_id]),
          )
        if (rows.length < 1000) break
        cursor = rows.at(-1).user_id
      }
      await redis.expire(key(id), 172800)
      await redis.set(ready(id), '1', 'EX', 172800)
      return true
    } finally {
      await redis.eval(
        "if redis.call('GET',KEYS[1])==ARGV[1] then return redis.call('DEL',KEYS[1]) end return 0",
        1,
        lock,
        token,
      )
    }
  } catch {
    return false
  }
}
async function snapshot(db, redis, id) {
  try {
    const cached = await redis?.get(cacheKey(id))
    if (cached) return JSON.parse(cached)
  } catch {}
  const cached = local.get(id)
  if (cached && cached.until > Date.now()) return cached.value
  if (pending.has(id)) return pending.get(id)
  const task = (async () => {
    const rows = await db.execute(
      sql`SELECT a.user_id,a.points,a.elapsed_ms,concat(u.first_name,CASE WHEN coalesce(u.last_name,'')='' THEN '' ELSE ' '||left(u.last_name,1)||'.' END) AS name FROM quiz_attempts a JOIN users u ON u.id=a.user_id WHERE a.quiz_id=${id} AND a.published_at IS NOT NULL AND voided_at IS NULL ORDER BY a.points DESC,a.elapsed_ms,a.user_id DESC LIMIT 50`,
    )
    const [{ total }] = await db.execute(
      sql`SELECT count(*)::int AS total FROM quiz_attempts WHERE quiz_id=${id} AND published_at IS NOT NULL AND voided_at IS NULL`,
    )
    const value = { entries: rows, total, updatedAt: new Date().toISOString() }
    if (local.size >= 128) local.delete(local.keys().next().value)
    local.set(id, { value, until: Date.now() + 5000 })
    try {
      await redis?.set(cacheKey(id), JSON.stringify(value), 'EX', 10)
    } catch {}
    return value
  })().finally(() => pending.delete(id))
  pending.set(id, task)
  return task
}
export async function leaderboard(db, redis, id, userId) {
  const board = await snapshot(db, redis, id)
  const [own] = await db.execute(
    sql`SELECT points,elapsed_ms,published_at,status FROM quiz_attempts WHERE quiz_id=${id} AND user_id=${userId}`,
  )
  let rank = null
  if (own?.published_at) {
    if (await ensureRanks(db, redis, id, board.total)) {
      const position = await redis.zrevrank(key(id), userId).catch(() => null)
      if (position !== null) rank = position + 1
    }
    if (rank === null) {
      const [count] = await db.execute(
        sql`SELECT count(*)::int+1 AS rank FROM quiz_attempts WHERE quiz_id=${id} AND published_at IS NOT NULL AND voided_at IS NULL AND (points>${own.points} OR (points=${own.points} AND elapsed_ms<${own.elapsed_ms}) OR (points=${own.points} AND elapsed_ms=${own.elapsed_ms} AND user_id>${userId}::uuid))`,
      )
      rank = count.rank
    }
  }
  return {
    entries: board.entries.map((row, i) => ({
      rank: i + 1,
      name: row.name,
      points: row.points,
      elapsedMs: row.elapsed_ms,
      isYou: row.user_id === userId,
    })),
    total: board.total,
    updatedAt: board.updatedAt,
    yourRank: rank,
    publicationPending:
      own &&
      ['SUBMITTED', 'TIMED_OUT'].includes(own.status) &&
      !own.published_at,
    publicationTargetSeconds: 600,
  }
}
export function startQuizWorker(app, db, redis) {
  let busy = false,
    stopped = false,
    subscriber,
    activeRun
  const tick = async () => {
    if (busy || stopped) return
    busy = true
    try {
      await expireAttempts(db)
      const rows = await db.transaction((tx) =>
        tx.execute(
          sql`WITH batch AS (SELECT id FROM quiz_attempts WHERE status IN ('SUBMITTED','TIMED_OUT') AND published_at IS NULL AND voided_at IS NULL ORDER BY finished_at LIMIT 1000 FOR UPDATE SKIP LOCKED) UPDATE quiz_attempts a SET published_at=now() FROM batch WHERE a.id=batch.id RETURNING a.quiz_id,a.user_id,a.points,a.elapsed_ms`,
        ),
      )
      for (const id of new Set(rows.map((r) => r.quiz_id))) {
        local.delete(id)
        try {
          const entries = rows.filter((r) => r.quiz_id === id)
          if (redis) {
            await redis.zadd(
              key(id),
              ...entries.flatMap((r) => [rankingScore(r), r.user_id]),
            )
            await redis.expire(key(id), 172800)
            await redis.del(cacheKey(id))
            await redis.publish('quiz:leaderboards', id)
          }
        } catch {
          app.log.warn(
            'Quiz leaderboard cache is unavailable; database results are retained.',
          )
        }
        quizEvents.emit(id)
      }
      if (rows.length === 1000) setTimeout(trigger, 250).unref()
    } catch (error) {
      app.log.error(
        { err: error },
        'Quiz publication worker failed; pending results will retry.',
      )
    } finally {
      busy = false
    }
  }
  const trigger = () => {
    if (!busy && !stopped) activeRun = tick()
  }
  const timer = setInterval(trigger, 5000)
  timer.unref()
  app.addHook('onReady', async () => {
    if (redis)
      try {
        subscriber = redis.duplicate({ lazyConnect: true })
        subscriber.on('error', () => {})
        subscriber.on('message', (_channel, id) => {
          local.delete(id)
          quizEvents.emit(id)
        })
        await subscriber.connect()
        await subscriber.subscribe('quiz:leaderboards')
      } catch {
        app.log.warn('Quiz live notifications are using periodic refresh.')
      }
    trigger()
  })
  app.addHook('onClose', async () => {
    stopped = true
    clearInterval(timer)
    await activeRun
    subscriber?.disconnect()
  })
}
