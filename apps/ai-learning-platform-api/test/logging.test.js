import { test } from 'node:test'
import assert from 'node:assert/strict'
import { Writable } from 'node:stream'
import { formatLog } from '../src/logging/format.js'
import { createLogger } from '../src/logging/logger.js'

test('logs use the required timestamp/process prefix and retain request context', () => {
  const line = formatLog({
    time: Date.UTC(2026, 10, 28),
    level: 30,
    msg: 'Request completed',
    reqId: 'req-1',
    res: { statusCode: 200 },
    responseTime: 1.25,
  })
  assert.equal(
    line,
    '2026-11-28T00:00:00.000Z: [ed-api]: INFO Request completed {"reqId":"req-1","res":{"statusCode":200},"responseTime":1.25}\n',
  )
})

test('messages and process names cannot inject additional log lines', () => {
  const line = formatLog(
    {
      time: 0,
      level: 50,
      msg: 'Failure\nforged entry\rnext',
      err: { stack: 'at test\nat handler' },
    },
    'ed-api\n[fake]',
  )
  assert.equal(line.split('\n').length, 2)
  assert.ok(line.includes('Failure\\nforged entry\\rnext'))
  assert.match(line, /\[ed-api--fake-\]: ERROR/)
})

test('request secrets, query strings and bound database values are excluded', () => {
  const lines = []
  const destination = new Writable({
    write(chunk, _encoding, done) {
      lines.push(chunk.toString())
      done()
    },
  })
  const logger = createLogger({ destination })
  const error = Object.assign(
    new Error('Failed query with private@example.test and secret-value'),
    {
      query: 'insert into users values (secret-value)',
      cause: { code: '23505' },
    },
  )
  logger.error(
    {
      err: error,
      password: 'secret-value',
      token: 'private-token',
      req: {
        method: 'POST',
        url: '/api/auth/login?password=secret-value',
        headers: {
          authorization: 'Bearer secret-value',
          cookie: 'session=secret-value',
        },
        body: { password: 'secret-value' },
      },
    },
    'Request failed',
  )
  const record = JSON.parse(lines.join('').trim())
  const formatted = formatLog(record)
  assert.ok(!formatted.includes('secret-value'))
  assert.ok(!formatted.includes('private-token'))
  assert.ok(!formatted.includes('private@example.test'))
  assert.match(formatted, /Database operation failed/)
  assert.equal(record.req.path, '/api/auth/login')
})

test('the worker transport emits the same format in the running logger', async () => {
  const { spawn } = await import('node:child_process')
  const script = `import { createLogger } from './src/logging/logger.js'; const logger = createLogger(); logger.info('worker-format-check');`
  const child = spawn(process.execPath, ['--input-type=module', '-e', script], {
    stdio: ['ignore', 'pipe', 'pipe'],
  })
  let output = ''
  let errors = ''
  child.stdout.on('data', (chunk) => {
    output += chunk
  })
  child.stderr.on('data', (chunk) => {
    errors += chunk
  })
  const code = await new Promise((resolve, reject) => {
    child.once('error', reject)
    child.once('exit', resolve)
  })
  assert.equal(code, 0, errors)
  assert.match(
    output,
    /^\d{4}-\d{2}-\d{2}T[^\n]+Z: \[ed-api\]: INFO worker-format-check\n$/,
  )
})
