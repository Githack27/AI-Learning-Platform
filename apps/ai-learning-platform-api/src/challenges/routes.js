import { z } from 'zod'
import { ensureNoActiveQuiz } from '../quiz/service.js'
import { authenticatedUser } from '../auth/routes.js'
import { parse } from '../http/validation.js'
import { codeRequest, codeLanguages } from '../code/routes.js'
import { runCodingSkill } from './model.js'
import { enrollLearners, generateWeekly } from './generation.js'
import { hintSchema } from './contracts.js'
import {
  codingOverview,
  publicChallenge,
  earlierProgress,
  enqueueAttempt,
  attemptView,
} from './service.js'
import { judgeNext } from './judge.js'

const executable = codeLanguages.filter(
  (id) => !['xml', 'css', 'json'].includes(id),
)
const source = codeRequest.shape.code.refine((s) => s.trim().length > 0)
const submit = z
  .object({
    code: source,
    mode: z.enum(['run', 'submit']),
    language: z.enum(executable),
    requestId: z.uuid(),
  })
  .strict()
const question = z.string().trim().min(1, 'Enter a question.').max(1000)
const hint = z
  .object({
    challengeId: z.uuid().nullable(),
    language: z.enum(codeLanguages).nullable(),
    code: z.string().max(65536),
    question,
    history: z.array(hintSchema.extend({ question })).max(2).default([]),
  })
  .strict()

function startWorker(app, db, { fetcher, codeFetcher }) {
  const stop = new AbortController()
  let generation,
    judging,
    enrollAt = 0
  function pump() {
    if (stop.signal.aborted) return
    if (!generation) {
      generation = (async () => {
        if (Date.now() >= enrollAt) {
          await enrollLearners(db)
          enrollAt = Date.now() + 60000
        }
        await generateWeekly(db, {
          fetcher,
          signal: AbortSignal.any([stop.signal, AbortSignal.timeout(175000)]),
        })
      })()
        .catch(() => app.log.warn('Weekly coding set generation will retry.'))
        .finally(() => {
          generation = null
        })
    }
    if (!judging) {
      judging = judgeNext(db, {
        fetcher,
        codeFetcher,
        signal: AbortSignal.any([stop.signal, AbortSignal.timeout(325000)]),
      })
        .catch(() => app.log.warn('Coding challenge judge will retry.'))
        .finally(() => {
          judging = null
        })
    }
  }
  const timer = setInterval(pump, 4000)
  timer.unref()
  app.addHook('onReady', async () => pump())
  app.addHook('onClose', async () => {
    stop.abort()
    clearInterval(timer)
    await Promise.allSettled([generation, judging])
  })
}
export function registerChallengeRoutes(app, db, options = {}) {
  if (options.worker) startWorker(app, db, options)
  const idOf = (req) => authenticatedUser(db, req).then((user) => user.id)
  app.addHook('onRequest', async (req, reply) => {
    if (req.routeOptions.url?.startsWith('/api/coding'))
      reply.header('Cache-Control', 'private, no-store')
  })
  app.get('/api/coding', async (req) => codingOverview(db, await idOf(req)))
  app.get('/api/coding/history', async (req) =>
    earlierProgress(
      db,
      await idOf(req),
      parse(z.uuid().optional(), req.query.before),
    ),
  )
  app.get('/api/coding/attempts/:id', async (req) =>
    attemptView(db, await idOf(req), parse(z.uuid(), req.params.id)),
  )
  app.post(
    '/api/coding/:id/attempts',
    {
      bodyLimit: 350000,
      config: { rateLimit: { max: 25, timeWindow: '1 minute' } },
    },
    async (req, reply) => {
      const result = await enqueueAttempt(
        db,
        await idOf(req),
        parse(z.uuid(), req.params.id),
        parse(submit, req.body),
      )
      return reply.code(202).send(result)
    },
  )
  app.post(
    '/api/coding/hint',
    {
      bodyLimit: 350000,
      config: { rateLimit: { max: 12, timeWindow: '1 minute' } },
    },
    async (req) => {
      const owner = await idOf(req),
        input = parse(hint, req.body)
      await ensureNoActiveQuiz(db, owner)
      const problem = input.challengeId
        ? await publicChallenge(db, owner, input.challengeId)
        : null
      const { value } = await runCodingSkill(db, owner, 'coding_hint', {
        signal: AbortSignal.timeout(120000),
        fetcher: options.fetcher,
        input: {
          problem,
          language: input.language,
          studentDraft: input.code.slice(0, 3500),
          history: input.history.map(({ question, reply }) => ({
            question: question.slice(0, 500),
            reply: reply.slice(0, 800),
          })),
          question: input.question,
        },
      })
      return value
    },
  )
}
