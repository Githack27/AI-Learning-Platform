import { test } from 'node:test'
import assert from 'node:assert/strict'
import { buildApp } from '../src/app.js'
import { codeLanguages, codeRequest } from '../src/code/routes.js'

const user = { id: 'code-student' }
const db = {
  select() {
    const query = {
      from() {
        return query
      },
      innerJoin() {
        return query
      },
      where() {
        return query
      },
      async limit() {
        return [user]
      },
    }
    return query
  },
}
const headers = {
  'x-csrf-protection': '1',
  cookie: 'alp_session=' + 'a'.repeat(43),
}
const payload = { language: 'python', code: 'print("hello")' }
const passed = {
  ok: true,
  status: 'passed',
  phase: 'runtime',
  stdout: 'hello\n',
  stderr: '',
  diagnostics: [],
  exitCode: 0,
  durationMs: 20,
}
const response = (value = passed) => Response.json(value)

test('code contracts bound UTF-8 source and input and reject execution overrides', () => {
  for (const language of codeLanguages)
    assert.equal(codeRequest.parse({ ...payload, language }).action, 'run')
  for (const extra of [{ image: 'custom' }, { command: 'rm' }, { uid: 0 }])
    assert.equal(codeRequest.safeParse({ ...payload, ...extra }).success, false)
  assert.equal(
    codeRequest.safeParse({ ...payload, language: 'unknown' }).success,
    false,
  )
  assert.equal(
    codeRequest.safeParse({ ...payload, action: 'shell' }).success,
    false,
  )
  assert.equal(
    codeRequest.safeParse({ ...payload, code: 'é'.repeat(32769) }).success,
    false,
  )
  assert.equal(
    codeRequest.safeParse({ ...payload, stdin: 'x'.repeat(16385) }).success,
    false,
  )
})

test('compiler routes require a session and same-origin protection', async () => {
  const app = buildApp({ db })
  try {
    assert.equal((await app.inject('/api/code/languages')).statusCode, 401)
    assert.equal(
      (await app.inject({ method: 'POST', url: '/api/code/execute', payload }))
        .statusCode,
      403,
    )
    assert.equal(
      (
        await app.inject({
          method: 'POST',
          url: '/api/code/execute',
          payload,
          headers: { 'x-csrf-protection': '1' },
        })
      ).statusCode,
      401,
    )
    assert.equal(
      (
        await app.inject({
          method: 'POST',
          url: '/api/code/execute',
          payload,
          headers: { ...headers, origin: 'https://other.example' },
        })
      ).statusCode,
      403,
    )
  } finally {
    await app.close()
  }
})

test('compiler proxy sends only the bounded language request with internal authentication', async () => {
  const previous = process.env.KNOWLEDGE_INTERNAL_TOKEN
  process.env.KNOWLEDGE_INTERNAL_TOKEN = 'internal-test-token'
  let forwarded
  const app = buildApp({
    db,
    codeFetcher: async (url, options) => {
      forwarded = { url, options }
      return response()
    },
  })
  try {
    const result = await app.inject({
      method: 'POST',
      url: '/api/code/execute',
      headers,
      payload,
    })
    assert.equal(result.statusCode, 200, result.body)
    assert.equal(result.json().stdout, 'hello\n')
    assert.equal(result.headers['cache-control'], 'private, no-store')
    assert.ok(forwarded.url.endsWith('/internal/code'))
    assert.deepEqual(JSON.parse(forwarded.options.body), {
      ...payload,
      action: 'run',
      stdin: '',
    })
    assert.equal(
      forwarded.options.headers.Authorization,
      'Bearer internal-test-token',
    )
    assert.equal(forwarded.options.headers.cookie, undefined)
    assert.equal(
      (
        await app.inject({
          method: 'POST',
          url: '/api/code/execute',
          headers,
          payload: { ...payload, code: ' ' },
        })
      ).statusCode,
      400,
    )
  } finally {
    await app.close()
    if (previous === undefined) delete process.env.KNOWLEDGE_INTERNAL_TOKEN
    else process.env.KNOWLEDGE_INTERNAL_TOKEN = previous
  }
})

test('compiler errors preserve diagnostics and never expose internal failures', async () => {
  const previous = process.env.KNOWLEDGE_INTERNAL_TOKEN
  process.env.KNOWLEDGE_INTERNAL_TOKEN = 'internal-test-token'
  let next = response({
    ...passed,
    ok: false,
    status: 'failed',
    phase: 'syntax',
    stderr: 'invalid syntax',
    diagnostics: [
      {
        line: 2,
        column: 1,
        severity: 'error',
        source: 'python',
        message: 'invalid syntax',
      },
    ],
  })
  const app = buildApp({ db, codeFetcher: async () => next })
  const post = () =>
    app.inject({ method: 'POST', url: '/api/code/execute', headers, payload })
  try {
    const result = await post()
    assert.equal(result.statusCode, 200)
    assert.equal(result.json().diagnostics[0].line, 2)
    next = response({ internalSecret: 'must-not-leak' })
    const invalid = await post()
    assert.equal(invalid.statusCode, 503)
    assert.ok(!invalid.body.includes('must-not-leak'))
    next = new Response('private worker details', { status: 500 })
    const failed = await post()
    assert.equal(failed.statusCode, 503)
    assert.ok(!failed.body.includes('private worker details'))
    next = response()
    assert.equal(
      (await post()).statusCode,
      200,
      'failure must release the account lock',
    )
  } finally {
    await app.close()
    if (previous === undefined) delete process.env.KNOWLEDGE_INTERNAL_TOKEN
    else process.env.KNOWLEDGE_INTERNAL_TOKEN = previous
  }
})

test('an account cannot start overlapping compiler jobs', async () => {
  const previous = process.env.KNOWLEDGE_INTERNAL_TOKEN
  process.env.KNOWLEDGE_INTERNAL_TOKEN = 'internal-test-token'
  let entered, release
  const started = new Promise((resolve) => {
    entered = resolve
  })
  const gate = new Promise((resolve) => {
    release = resolve
  })
  const app = buildApp({
    db,
    codeFetcher: async () => {
      entered()
      await gate
      return response()
    },
  })
  try {
    const first = app.inject({
      method: 'POST',
      url: '/api/code/execute',
      headers,
      payload,
    })
    // Start the lazy injection before waiting for the worker.
    const pending = first.then((value) => value)
    await started
    const duplicate = await app.inject({
      method: 'POST',
      url: '/api/code/execute',
      headers,
      payload,
    })
    assert.equal(duplicate.statusCode, 409)
    release()
    assert.equal((await pending).statusCode, 200)
  } finally {
    release()
    await app.close()
    if (previous === undefined) delete process.env.KNOWLEDGE_INTERNAL_TOKEN
    else process.env.KNOWLEDGE_INTERNAL_TOKEN = previous
  }
})
