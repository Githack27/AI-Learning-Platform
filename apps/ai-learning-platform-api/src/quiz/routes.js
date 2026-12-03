import { z } from 'zod'
import { sql } from 'drizzle-orm'
import { authenticatedUser } from '../auth/routes.js'
import { readProfile } from '../auth/profile.js'
import { parse, fail } from '../http/validation.js'
import { tokenHash, sessionCookie } from '../auth/security.js'
import {
  quizListing,
  startQuiz,
  updateAttempt,
  answerInput,
  userLock,
} from './service.js'
import { authorizeBoard } from './service.js'
import { leaderboard, startQuizWorker, quizEvents } from './leaderboard.js'
export function registerQuizRoutes(app, db, { redis, worker = false } = {}) {
  if (worker) startQuizWorker(app, db, redis)
  app.addHook('onRequest', async (request, reply) => {
    if (request.url.startsWith('/api/quizzes'))
      reply.header('Cache-Control', 'private, no-store')
  })
  app.get('/api/quizzes', async (request) =>
    quizListing(db, (await authenticatedUser(db, request)).id),
  )
  app.post('/api/quizzes/:id/start', async (request) => {
    const user = await authenticatedUser(db, request)
    parse(z.object({ accepted: z.literal(true) }).strict(), request.body)
    return startQuiz(
      db,
      user.id,
      parse(z.uuid(), request.params.id),
      tokenHash(request.cookies[sessionCookie]),
    )
  })
  for (const action of ['heartbeat', 'submit', 'forfeit'])
    app.post(
      '/api/quizzes/attempts/:id/' + action,
      {
        config: {
          rateLimit: {
            max: action === 'heartbeat' ? 40 : 15,
            timeWindow: '1 minute',
          },
        },
      },
      async (request) => {
        const user = await authenticatedUser(db, request),
          id = parse(z.uuid(), request.params.id)
        const input =
          action === 'forfeit'
            ? parse(z.object({}).strict(), request.body)
            : parse(answerInput, request.body)
        return updateAttempt(
          db,
          user.id,
          id,
          tokenHash(request.cookies[sessionCookie]),
          request.headers['x-quiz-access'],
          action,
          input,
        )
      },
    )
  app.get('/api/quizzes/:id/leaderboard', async (request) => {
    const user = await authenticatedUser(db, request),
      id = parse(z.uuid(), request.params.id)
    await authorizeBoard(db, user.id, id)
    return leaderboard(db, redis, id, user.id)
  })
  const connections = new Set(),
    perUser = new Map()
  app.get('/api/quizzes/:id/events', async (request, reply) => {
    const user = await authenticatedUser(db, request),
      id = parse(z.uuid(), request.params.id)
    await authorizeBoard(db, user.id, id)
    if (connections.size >= 512 || (perUser.get(user.id) || 0) >= 2)
      fail('Too many live leaderboard connections. Close an unused tab.', 429)
    reply.hijack()
    const response = reply.raw
    response.writeHead(200, {
      'Content-Type': 'text/event-stream',
      'Cache-Control': 'private, no-cache, no-transform',
      Connection: 'keep-alive',
      'X-Accel-Buffering': 'no',
    })
    response.flushHeaders()
    connections.add(response)
    perUser.set(user.id, (perUser.get(user.id) || 0) + 1)
    let active = true,
      busy = false
    const send = async () => {
      if (!active || busy) return
      busy = true
      try {
        const value = await leaderboard(db, redis, id, user.id)
        if (active) {
          if (response.writableLength > 65536) response.end()
          else
            response.write(
              'event: leaderboard\ndata: ' + JSON.stringify(value) + '\n\n',
            )
        }
      } catch {
        if (active) response.write('event: retry\ndata: {}\n\n')
      } finally {
        busy = false
      }
    }
    quizEvents.on(id, send)
    const timer = setInterval(send, 15000),
      ttl = setTimeout(() => response.end(), 600000)
    response.on('close', () => {
      active = false
      clearInterval(timer)
      clearTimeout(ttl)
      quizEvents.off(id, send)
      connections.delete(response)
      perUser.set(user.id, Math.max(0, (perUser.get(user.id) || 1) - 1))
      if (!perUser.get(user.id)) perUser.delete(user.id)
    })
    await send()
  })
  app.addHook('preClose', async () => {
    for (const res of connections) res.end()
  })
  app.patch('/api/profile/school-group', async (request) => {
    const user = await authenticatedUser(db, request)
    const { school_group_id } = parse(
      z
        .object({ school_group_id: z.number().int().positive().max(32767) })
        .strict(),
      request.body,
    )
    await db.transaction(async (tx) => {
      await userLock(tx, user.id)
      const [active] = await tx.execute(
        sql`SELECT id FROM quiz_attempts WHERE user_id=${user.id} AND status='ACTIVE' AND lease_expires_at>now() AND deadline>now()`,
      )
      if (active)
        fail('Finish your active quiz before changing your subject group.', 409)
      const [group] = await tx.execute(
        sql`SELECT id FROM school_groups WHERE id=${school_group_id} AND is_active`,
      )
      if (!group) fail('Choose an available subject group.', 400)
      const rows = await tx.execute(
        sql`UPDATE school_learner_details d SET school_group_id=${school_group_id},updated_at=now() FROM learner_profiles p,school_classes c WHERE p.id=d.learner_profile_id AND p.user_id=${user.id} AND c.id=d.school_class_id AND c.code IN ('CLASS_11','CLASS_12') RETURNING d.learner_profile_id`,
      )
      if (!rows.length)
        fail('Subject groups apply only to Classes 11 and 12.', 400)
    })
    return readProfile(db, user)
  })
}
