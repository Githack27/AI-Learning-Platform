import { registerClassTaskRoutes } from './teachers/tasks/routes.js'
import { registerInstituteRoute } from './auth/institute-route.js'
import { registerQuizRoutes } from './quiz/routes.js'
import { registerExamRoutes } from './exams/routes.js'
import { startMemoryWorker } from './assistant/memory-worker.js'
import Fastify from 'fastify'
import { registerCodeRoutes } from './code/routes.js'
import { registerChallengeRoutes } from './challenges/routes.js'
import { registerNoteRoutes } from './notes/routes.js'
import cookie from '@fastify/cookie'
import rateLimit from '@fastify/rate-limit'
import { sql } from 'drizzle-orm'
import { registerAuthRoutes } from './auth/routes.js'
import { registerLookupRoutes } from './lookups/routes.js'
import { fail } from './http/validation.js'
import { allowedAppOrigins } from './http/origins.js'
import { registerKnowledgeRoutes } from './knowledge/routes.js'
import { registerAssistantRoutes } from './assistant/routes.js'
import { registerPuzzleRoutes } from './puzzles/routes.js'
import { registerAssessmentRoutes } from './assessments/routes.js'
import { startAssessmentWorker } from './assessments/worker.js'
import { assistantCache } from './assistant/cache.js'
import { registerHomeworkRoutes } from './homework/routes.js'
import { registerActivityRoutes } from './activity/routes.js'

export function buildApp({
  db,
  appOrigin = process.env.APP_ORIGIN || 'http://localhost:5173',
  production = process.env.NODE_ENV === 'production',
  secureCookies = process.env.COOKIE_SECURE === undefined
    ? production
    : process.env.COOKIE_SECURE === 'true',
  rateLimitRedis,
  rateLimitNamespace = 'alp:ratelimit:',
  authLimit,
  assistantFetcher,
  attachmentExtractor,
  assessmentDocumentFetcher,
  examCameraFetcher,
  assessmentStore,
  codeFetcher,
  notesStore,
  knowledgeQueueFactory,
  homeworkWorker = false,
  ...options
} = {}) {
  const permittedOrigins = allowedAppOrigins(appOrigin)
  const app = Fastify({ bodyLimit: 32768, ...options })
  app.register(cookie)
  app.register(rateLimit, {
    max: 180,
    timeWindow: '1 minute',
    ...(rateLimitRedis
      ? { redis: rateLimitRedis, nameSpace: rateLimitNamespace }
      : {}),
  })
  app.addHook('onRequest', async (request, reply) => {
    reply.header('X-Content-Type-Options', 'nosniff')
    if (request.url.startsWith('/api/auth'))
      reply.header('Cache-Control', 'no-store')
    if (['POST', 'PUT', 'PATCH', 'DELETE'].includes(request.method)) {
      if (request.headers['x-csrf-protection'] !== '1')
        fail('A same-origin request is required.', 403)
      if (
        request.headers.origin &&
        !permittedOrigins.has(request.headers.origin)
      )
        fail('This origin is not allowed.', 403)
      if (request.headers['sec-fetch-site'] === 'cross-site')
        fail('Cross-site requests are not allowed.', 403)
    }
  })
  app.setErrorHandler((error, request, reply) => {
    const dbError = error.cause || error
    if (dbError.code === '23505') {
      if (!dbError.constraint_name?.startsWith('users_'))
        return reply.code(409).send({ message: 'This record already exists.' })
      const field = dbError.constraint_name?.includes('username')
        ? 'account.username'
        : 'account.email'
      return reply.code(409).send({
        message: 'This email or username is already in use.',
        fields: { [field]: 'Already in use. Try another or sign in.' },
      })
    }
    const status = error.statusCode || 500
    if (status >= 500) request.log.error({ err: error }, 'Request failed')
    reply.code(status).send({
      message:
        status >= 500 && status !== 503 && error.safeToExpose !== true
          ? 'Something went wrong. Please try again.'
          : error.message,
      ...(error.fields ? { fields: error.fields } : {}),
    })
  })

  app.get('/api/health', async () => ({ status: 'ok' }))

  app.get('/api/hello', async () => ({
    message: 'Hello from the AI Learning Platform API!',
  }))

  if (db) {
    app.get('/api/ready', async () => {
      await db.execute(sql`SELECT 1`)
      if (rateLimitRedis) await rateLimitRedis.ping()
      return { status: 'ok' }
    })
    // Register after the cookie and rate-limit plugins have installed their hooks.
    app.register(async (routes) => {
      registerLookupRoutes(routes, db)
      registerClassTaskRoutes(routes, db)
      registerInstituteRoute(routes, db)
      registerChallengeRoutes(routes, db, {worker:homeworkWorker,fetcher:assistantFetcher,codeFetcher})
      registerExamRoutes(routes, db, { worker: homeworkWorker, fetcher: assistantFetcher, cameraFetcher: examCameraFetcher })
      registerQuizRoutes(routes, db, {
        redis: rateLimitRedis,
        worker: homeworkWorker,
      })
      registerActivityRoutes(routes, db)
      registerNoteRoutes(routes, db, { store: notesStore })
      registerCodeRoutes(routes, db, {
        redis: rateLimitRedis,
        fetcher: codeFetcher,
      })
      registerAuthRoutes(routes, db, { production: secureCookies, authLimit })
      registerPuzzleRoutes(routes, db, { redis: rateLimitRedis })
      if (homeworkWorker)
        startMemoryWorker(routes, db, {
          fetcher: assistantFetcher,
          cache: assistantCache(rateLimitRedis),
        })
      registerAssessmentRoutes(routes, db, {
        fetcher: assessmentDocumentFetcher,
        store: assessmentStore,
      })
      if (homeworkWorker)
        startAssessmentWorker(routes, db, {
          fetcher: assistantFetcher,
          cache: assistantCache(rateLimitRedis),
        })
      registerHomeworkRoutes(routes, db, {
        redis: rateLimitRedis,
        fetcher: assistantFetcher,
        worker: homeworkWorker,
      })
      registerKnowledgeRoutes(routes, db, {
        queueFactory: knowledgeQueueFactory,
      })
      registerAssistantRoutes(routes, db, {
        redis: rateLimitRedis,
        fetcher: assistantFetcher,
        attachmentExtractor,
        assessmentDocumentFetcher,
        assessmentStore,
      })
    })
  }

  return app
}
