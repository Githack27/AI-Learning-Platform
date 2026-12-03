import { z } from 'zod'
import { authenticatedUser } from '../auth/routes.js'
import { tokenHash, sessionCookie } from '../auth/security.js'
import { parse } from '../http/validation.js'
import {
  examList,
  expireExams,
  inspectFrame,
  startExam,
  changeExam,
} from './service.js'
import { frameSchema, browserSignals, responseSchema } from './contracts.js'
import { generateNextExam } from './generation.js'

const seq = z.number().int().positive().max(1000000)
const schemas = {
  save: responseSchema,
  submit: responseSchema,
  camera: z.object({ frame: frameSchema, seq }).strict(),
  incident: z
    .object({ signal: z.enum(browserSignals), eventId: z.uuid() })
    .strict(),
}
export function registerExamRoutes(
  app,
  db,
  { worker, fetcher, cameraFetcher } = {},
) {
  app.decorateRequest('examOwner', null)
  // Many students can share a school IP. Give each authenticated learner a
  // separate allowance for autosaves and camera checks.
  async function keyGenerator(req) {
    try {
      req.examOwner = (await authenticatedUser(db, req)).id
      return 'exam:' + req.examOwner + ':' + req.routeOptions.url
    } catch (error) {
      if (error.statusCode !== 401) throw error
      return 'exam-guest:' + req.ip
    }
  }
  const limits = (max, bodyLimit = 150000) => ({
    bodyLimit,
    config: { rateLimit: { max, timeWindow: '1 minute', keyGenerator } },
  })
  async function ownerOf(req) {
    return req.examOwner || (await authenticatedUser(db, req)).id
  }
  app.addHook('onRequest', async (req, reply) => {
    if (req.routeOptions.url?.startsWith('/api/exams'))
      reply.header('Cache-Control', 'private, no-store')
  })
  app.get('/api/exams', limits(40), async (req) => {
    const id = await ownerOf(req)
    await expireExams(db, id)
    return { items: await examList(db, id), serverNow: new Date() }
  })
  app.post('/api/exams/camera-check', limits(18), async (req) => {
    await ownerOf(req)
    const { frame } = parse(z.object({ frame: frameSchema }).strict(), req.body)
    return { signal: await inspectFrame(frame, cameraFetcher) }
  })
  app.post('/api/exams/:id/start', limits(12), async (req) => {
    const owner = await ownerOf(req)
    const { frame } = parse(
      z.object({ accepted: z.literal(true), frame: frameSchema }).strict(),
      req.body,
    )
    return startExam(
      db,
      owner,
      parse(z.uuid(), req.params.id),
      tokenHash(req.cookies[sessionCookie]),
      frame,
      cameraFetcher,
    )
  })
  for (const [action, schema] of Object.entries(schemas)) {
    app.post('/api/exams/:id/' + action, limits(35, 750000), async (req) => {
      const owner = await ownerOf(req)
      const identity = {
        owner,
        id: parse(z.uuid(), req.params.id),
        session: tokenHash(req.cookies[sessionCookie]),
        token: req.headers['x-exam-access'],
      }
      return changeExam(
        db,
        identity,
        action,
        parse(schema, req.body),
        cameraFetcher,
      )
    })
  }
  if (!worker) return
  const stop = new AbortController()
  let running
  const pump = () => {
    if (running || stop.signal.aborted) return
    running = (async () => {
      await expireExams(db)
      await generateNextExam(db, {
        fetcher,
        signal: AbortSignal.any([stop.signal, AbortSignal.timeout(150000)]),
      })
    })()
      .catch(() => app.log.warn('Exam processing will retry.'))
      .finally(() => {
        running = null
      })
  }
  const timer = setInterval(pump, 10000)
  timer.unref()
  app.addHook('onClose', async () => {
    clearInterval(timer)
    stop.abort()
    await running
  })
}
