import { test } from 'node:test'
import assert from 'node:assert/strict'
import { buildApp } from '../src/app.js'
import { allowedAppOrigins } from '../src/http/origins.js'

test('loopback origins accept localhost, IPv4 and IPv6 on the configured protocol and port', () => {
  for (const host of ['localhost', '127.0.0.1', '[::1]']) {
    const origins = allowedAppOrigins(`http://${host}:38000`)
    assert.deepEqual(
      [...origins].sort(),
      [
        'http://localhost:38000',
        'http://127.0.0.1:38000',
        'http://[::1]:38000',
      ].sort(),
    )
    for (const rejected of [
      'http://localhost:5173',
      'http://127.0.0.1:38001',
      'https://localhost:38000',
      'http://localhost.evil.test:38000',
      'http://127.0.0.1.evil.test:38000',
      'null',
    ]) {
      assert.equal(origins.has(rejected), false, rejected)
    }
  }
})

test('configured origins normalize a trailing slash and default port', () => {
  assert.deepEqual(
    [...allowedAppOrigins('https://LEARN.example:443/')],
    ['https://learn.example'],
  )
  assert.ok(allowedAppOrigins('http://localhost:80/').has('http://127.0.0.1'))
})

test('same-origin auth requests through either local browser address pass the origin check', async () => {
  const app = buildApp({ appOrigin: 'http://127.0.0.1:38000' })
  app.post('/api/auth/origin-check', async () => ({ ok: true }))
  try {
    for (const origin of [
      'http://localhost:38000',
      'http://127.0.0.1:38000',
      'http://[::1]:38000',
    ]) {
      const response = await app.inject({
        method: 'POST',
        url: '/api/auth/origin-check',
        headers: {
          origin,
          'x-csrf-protection': '1',
          'sec-fetch-site': 'same-origin',
        },
        payload: {},
      })
      assert.equal(response.statusCode, 200, response.body)
    }
  } finally {
    await app.close()
  }
})

test('local aliases retain CSRF, cross-site, scheme and port protections', async () => {
  const app = buildApp({ appOrigin: 'http://127.0.0.1:38000' })
  app.post('/api/auth/origin-check', async () => ({ ok: true }))
  try {
    for (const headers of [
      { origin: 'http://localhost:38000' },
      {
        origin: 'http://localhost:38000',
        'x-csrf-protection': '1',
        'sec-fetch-site': 'cross-site',
      },
      ...[
        'https://localhost:38000',
        'http://localhost:5173',
        'http://localhost:38001',
        'https://untrusted.example',
        'null',
      ].map((origin) => ({ origin, 'x-csrf-protection': '1' })),
    ]) {
      const response = await app.inject({
        method: 'POST',
        url: '/api/auth/origin-check',
        headers,
        payload: {},
      })
      assert.equal(response.statusCode, 403, JSON.stringify(headers))
    }
  } finally {
    await app.close()
  }
})

test('a deployed hostname stays restricted to its explicit origin despite spoofed proxy headers', async () => {
  const app = buildApp({ appOrigin: 'https://learn.example', production: true })
  app.post('/api/auth/origin-check', async () => ({ ok: true }))
  try {
    for (const origin of [
      'https://learn.example',
      'http://learn.example',
      'https://other.example',
      'http://localhost:38000',
    ]) {
      const response = await app.inject({
        method: 'POST',
        url: '/api/auth/origin-check',
        headers: {
          origin,
          'x-csrf-protection': '1',
          host: origin.replace(/^https?:\/\//, ''),
          'x-forwarded-host': origin.replace(/^https?:\/\//, ''),
          'x-forwarded-proto': 'https',
        },
        payload: {},
      })
      assert.equal(
        response.statusCode,
        origin === 'https://learn.example' ? 200 : 403,
        origin,
      )
    }
  } finally {
    await app.close()
  }
})

test('invalid origin configuration fails before starting the server', () => {
  for (const origin of [
    'null',
    'not-a-url',
    'file:///tmp',
    'https://user:secret@learn.example',
    'https://learn.example/path',
    'https://learn.example?query=1',
    'https://learn.example#fragment',
  ]) {
    assert.throws(() => allowedAppOrigins(origin), /APP_ORIGIN/)
  }
})
