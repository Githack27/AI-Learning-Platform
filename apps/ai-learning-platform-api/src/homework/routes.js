import { z } from 'zod'
import { authenticatedUser } from '../auth/routes.js'
import { parse, fail } from '../http/validation.js'
import { tokenHash, sessionCookie } from '../auth/security.js'
import {
  taskOverview,
  submittedTaskReview,
  openTask,
  saveDraft,
  submitTask,
  verifyAccess,
  claimNotifications,
} from './service.js'
import { draftSchema, submissionSchema } from './contracts.js'
import { assistantCache } from '../assistant/cache.js'
import { startHomeworkWorker } from './worker.js'

export function registerHomeworkRoutes(
  app,
  db,
  { redis, fetcher = fetch, worker = false } = {},
) {
  async function student(request) {
    const user = await authenticatedUser(db, request)
    if (user.role_code !== 'STUDENT') fail('Only students can complete homework.', 403)
    return user
  }
  const cache = assistantCache(redis)
  if (worker) startHomeworkWorker(app, db, { fetcher, cache })
  app.addHook('onRequest', async (request, reply) => {
    if (request.url.startsWith('/api/tasks'))
      reply.header('Cache-Control', 'private, no-store')
  })
  app.get('/api/tasks', async (request) => {
    const user = await student(request)
    const { page, status, subject } = parse(
      z
        .object({
          status: z
            .enum(['all', 'ready', 'draft', 'grading', 'submitted', 'overdue'])
            .default('all'),
          subject: z.string().min(1).max(100).default('all'),
          page: z.coerce.number().int().min(1).max(1000).default(1),
        })
        .strict(),
      request.query,
    )
    return taskOverview(db, user.id, page, { status, subject, includeClassTasks: true })
  })
  app.get('/api/tasks/:id/review', async (request) => {
    const user = await student(request)
    return submittedTaskReview(db, user.id, parse(z.uuid(), request.params.id))
  })
  app.post('/api/tasks/notifications/claim', async (request) =>
    claimNotifications(db, (await student(request)).id),
  )
  const identify = async (request) => {
    const user = await student(request),
      id = parse(z.uuid(), request.params.id)
    if (request.headers['x-workspace-page'] !== 'tasks')
      fail('Open this homework from the Tasks page.', 403)
    return { user, id, sessionHash: tokenHash(request.cookies[sessionCookie]) }
  }
  app.post('/api/tasks/:id/open', async (request) => {
    const { user, id, sessionHash } = await identify(request)
    parse(z.object({}).strict(), request.body)
    return openTask(db, user.id, id, sessionHash)
  })
  for (const action of ['draft', 'submit'])
    app.post(
      `/api/tasks/:id/${action}`,
      {
        bodyLimit: 102400,
        config: {
          rateLimit: {
            max: action === 'submit' ? 8 : 40,
            timeWindow: '1 minute',
          },
        },
      },
      async (request) => {
        const { user, id, sessionHash } = await identify(request)
        verifyAccess(request.headers['x-task-access'], user.id, id, sessionHash)
        const input = parse(
          action === 'submit' ? submissionSchema : draftSchema,
          request.body,
        )
        if (action === 'draft') return saveDraft(db, user.id, id, input)
        const result = await submitTask(db, user.id, id, input, {
          fetcher,
          signal: AbortSignal.timeout(90000),
        })
        await cache.remove('spend:' + user.id)
        return result
      },
    )
}
