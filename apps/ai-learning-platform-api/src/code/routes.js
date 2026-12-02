import { randomUUID } from 'node:crypto'
import { z } from 'zod'
import { authenticatedUser } from '../auth/routes.js'
import { fail, parse } from '../http/validation.js'
import { assistantCache, hash } from '../assistant/cache.js'
import { limitedJson } from '../assistant/providers.js'

export const codeLanguages = [
  'python',
  'javascript',
  'typescript',
  'java',
  'cpp',
  'c',
  'csharp',
  'go',
  'rust',
  'sql',
  'bash',
  'xml',
  'css',
  'json',
]
export const codeRequest = z
  .object({
    language: z.enum(codeLanguages),
    action: z.enum(['check', 'run']).default('run'),
    code: z
      .string()
      .min(1)
      .refine(
        (value) => Buffer.byteLength(value, 'utf8') <= 65536,
        'Source must be at most 64 KB.',
      ),
    stdin: z
      .string()
      .default('')
      .refine(
        (value) => Buffer.byteLength(value, 'utf8') <= 16384,
        'Program input must be at most 16 KB.',
      ),
  })
  .strict()
const resultSchema = z.object({
  ok: z.boolean(),
  status: z.enum([
    'passed',
    'failed',
    'timeout',
    'output_limit',
    'unavailable',
  ]),
  phase: z.string().max(30),
  stdout: z.string().max(65536),
  stderr: z.string().max(65536),
  exitCode: z.number().int().nullable().optional(),
  language: z.enum(codeLanguages).optional(),
  action: z.enum(['check', 'run']).optional(),
  typeChecking: z
    .enum(['static', 'inferred', 'annotation-based', 'not-applicable'])
    .optional(),
  durationMs: z.number().nonnegative().optional(),
  diagnostics: z
    .array(
      z.object({
        line: z.number().int().positive(),
        column: z.number().int().positive(),
        severity: z.enum(['error', 'warning']),
        message: z.string().max(1500),
        source: z.string().max(50),
      }),
    )
    .max(100),
})
export function registerCodeRoutes(app, db, { redis, fetcher = fetch } = {}) {
  const cache = assistantCache(redis, { namespace: 'code:', maxKeys: 64 }),
    active = new Set()
  const base = (
    process.env.CODE_RUNNER_URL || 'http://code-runner:8000'
  ).replace(/\/$/, '')
  const headers = () => ({
    Authorization: 'Bearer ' + process.env.KNOWLEDGE_INTERNAL_TOKEN,
    'Content-Type': 'application/json',
  })
  app.get('/api/code/languages', async (request) => {
    await authenticatedUser(db, request)
    try {
      const response = await fetcher(base + '/internal/languages', {
        headers: headers(),
        signal: AbortSignal.timeout(5000),
      })
      if (!response.ok) throw Error('Unavailable')
      const values = await limitedJson(response, 32768)
      return z
        .array(
          z.object({
            id: z.enum(codeLanguages),
            executable: z.boolean(),
            typeChecking: z.string().max(30),
          }),
        )
        .parse(values)
    } catch {
      fail('The code toolchains are temporarily unavailable.', 503)
    }
  })
  app.post(
    '/api/code/execute',
    {
      bodyLimit: 196608,
      config: { rateLimit: { max: 20, timeWindow: '1 minute' } },
    },
    async (request, reply) => {
      const user = await authenticatedUser(db, request),
        body = parse(codeRequest, request.body)
      if (!body.code.trim())
        fail('Enter some code before checking or running.', 400)
      const cacheKey =
        'checked:' +
        hash({
          version: 'v1',
          userId: user.id,
          language: body.language,
          code: body.code,
        })
      reply.header('Cache-Control', 'private, no-store')
      if (body.action === 'check') {
        const cached = await cache.get(cacheKey, { userId: user.id })
        if (cached) return { ...cached, fromCache: true }
      }
      const lock = 'code:active:' + user.id,
        token = randomUUID()
      if (redis) {
        let acquired
        try {
          acquired = await redis.set(lock, token, 'PX', 70000, 'NX')
        } catch {
          fail('Code execution is temporarily unavailable.', 503)
        }
        if (!acquired)
          fail('A code request is already running for your account.', 409)
      } else {
        if (active.has(user.id))
          fail('A code request is already running for your account.', 409)
        if (active.size >= 16)
          fail('The compiler is busy. Please retry shortly.', 503)
        active.add(user.id)
      }
      const abort = new AbortController(),
        closed = () => {
          if (!reply.raw.writableEnded) abort.abort()
        }
      reply.raw.on('close', closed)
      try {
        if (!process.env.KNOWLEDGE_INTERNAL_TOKEN)
          fail('Code execution is not configured.', 503)
        const response = await fetcher(base + '/internal/code', {
          method: 'POST',
          headers: headers(),
          body: JSON.stringify(body),
          signal: AbortSignal.any([abort.signal, AbortSignal.timeout(65000)]),
        })
        if (!response.ok)
          fail(
            response.status === 503
              ? 'The compiler is busy or reached its resource limit. Please retry shortly.'
              : 'The code sandbox could not accept this request.',
            503,
          )
        const result = resultSchema.parse(await limitedJson(response, 262144))
        if (
          body.action === 'check' &&
          !['timeout', 'output_limit', 'unavailable'].includes(result.status)
        )
          await cache.put(cacheKey, result, 30, { userId: user.id })
        return result
      } catch (error) {
        if (error.statusCode) throw error
        fail(
          'The code sandbox was interrupted or reached its resource limit. Please retry.',
          503,
        )
      } finally {
        reply.raw.off('close', closed)
        if (redis)
          await redis
            .eval(
              "if redis.call('GET',KEYS[1])==ARGV[1] then return redis.call('DEL',KEYS[1]) end return 0",
              1,
              lock,
              token,
            )
            .catch(() => {})
        else active.delete(user.id)
      }
    },
  )
}
