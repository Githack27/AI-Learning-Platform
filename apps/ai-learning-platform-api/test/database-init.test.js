import { test } from 'node:test'
import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import postgres from 'postgres'
import { ensureDatabases, sqlLiteral } from '../src/db/ensure-databases.js'

test('database provisioning rejects identical database or login names before connecting', async () => {
  await assert.rejects(
    ensureDatabases({
      databaseUrl: 'postgresql://admin:pw@invalid/app',
      databaseName: 'app',
      password: 'example',
    }),
    /must be different/,
  )
  await assert.rejects(
    ensureDatabases({
      databaseUrl: 'postgresql://litellm:pw@invalid/app',
      password: 'example',
    }),
    /must be different/,
  )
  assert.throws(() => sqlLiteral('invalid\0password'), /null bytes/)
})

test('shared database provisioning is repeatable, retains data, and isolates the LiteLLM role', async () => {
  if (
    !process.env.TEST_DATABASE_URL ||
    !new URL(process.env.TEST_DATABASE_URL).pathname.endsWith('_test')
  )
    throw new Error('A dedicated TEST_DATABASE_URL is required.')
  const base = new URL(process.env.TEST_DATABASE_URL)
  base.pathname = '/postgres'
  const admin = postgres(base.toString(), { max: 1, onnotice: () => {} })
  const suffix = randomUUID().replaceAll('-', '').slice(0, 12)
  const appName = `ed_app_${suffix}_test`
  const databaseName = `ed_llm_${suffix}_test`
  const roleName = `ed_llm_${suffix}`
  const password = `${randomUUID()}'\\quoted-password`
  let appCreated = false
  let roleClient
  let deniedClient
  try {
    await admin`CREATE DATABASE ${admin(appName)}`
    appCreated = true
    const appUrl = new URL(base)
    appUrl.pathname = `/${appName}`
    const options = {
      databaseUrl: appUrl.toString(),
      databaseName,
      roleName,
      password,
    }
    await ensureDatabases(options)
    const roleUrl = new URL(base)
    roleUrl.username = roleName
    roleUrl.password = password
    roleUrl.pathname = `/${databaseName}`
    roleClient = postgres(roleUrl.toString(), { max: 1 })
    await roleClient`CREATE TABLE retained_data (value text)`
    await roleClient`INSERT INTO retained_data VALUES ('preserved')`
    await ensureDatabases(options)
    assert.equal(
      (await roleClient`SELECT value FROM retained_data`)[0].value,
      'preserved',
    )
    const [role] =
      await admin`SELECT rolsuper, rolcreatedb, rolcreaterole, rolreplication, rolconnlimit FROM pg_roles WHERE rolname = ${roleName}`
    assert.deepEqual(
      { ...role },
      {
        rolsuper: false,
        rolcreatedb: false,
        rolcreaterole: false,
        rolreplication: false,
        rolconnlimit: 20,
      },
    )
    const forbiddenUrl = new URL(roleUrl)
    forbiddenUrl.pathname = `/${appName}`
    deniedClient = postgres(forbiddenUrl.toString(), {
      max: 1,
      connect_timeout: 2,
    })
    await assert.rejects(
      deniedClient`SELECT 1`,
      (error) => error.code === '42501',
    )
  } finally {
    await roleClient?.end()
    await deniedClient?.end()
    const [existing] =
      await admin`SELECT 1 FROM pg_database WHERE datname = ${databaseName}`
    if (existing) await admin`DROP DATABASE ${admin(databaseName)}`
    if (appCreated) await admin`DROP DATABASE ${admin(appName)}`
    await admin`DROP ROLE IF EXISTS ${admin(roleName)}`
    await admin.end()
  }
})
