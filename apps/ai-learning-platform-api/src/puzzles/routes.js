import { z } from 'zod'
import { authenticatedUser } from '../auth/routes.js'
import { parse } from '../http/validation.js'
import { assistantCache } from '../assistant/cache.js'
import { dailyPuzzleState, puzzleAction } from './service.js'

const action = {
  day: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  requestId: z.uuid(),
}
const actionSchema = z.object(action).strict()
const answerSchema = z
  .object({ ...action, answer: z.string().trim().min(1).max(120) })
  .strict()
export function registerPuzzleRoutes(app, db, { redis } = {}) {
  const cache = assistantCache(redis, { namespace: 'puzzles:', maxKeys: 4 })
  app.get('/api/puzzles/daily', async (request, reply) => {
    const user = await authenticatedUser(db, request)
    reply.header('Cache-Control', 'private, no-store')
    return dailyPuzzleState(db, user.id, { cache })
  })
  for (const kind of ['answer', 'hint', 'reveal']) {
    app.post(
      `/api/puzzles/daily/${kind}`,
      { config: { rateLimit: { max: 30, timeWindow: '1 minute' } } },
      async (request, reply) => {
        const user = await authenticatedUser(db, request)
        const input = parse(
          kind === 'answer' ? answerSchema : actionSchema,
          request.body,
        )
        reply.header('Cache-Control', 'private, no-store')
        return puzzleAction(db, user.id, kind, input, { cache })
      },
    )
  }
}
