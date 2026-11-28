import postgres from 'postgres'

const testUrl = new URL(process.env.TEST_DATABASE_URL || '')
const testName = decodeURIComponent(testUrl.pathname.slice(1))
if (!/^[a-zA-Z0-9_]+_test$/.test(testName))
  throw new Error('TEST_DATABASE_URL must name a dedicated *_test database.')
const adminUrl = new URL(process.env.DATABASE_URL || testUrl)
if (testUrl.host !== adminUrl.host || testUrl.username !== adminUrl.username)
  throw new Error(
    'The test database must use the project PostgreSQL server and user.',
  )
adminUrl.pathname = '/postgres'
const client = postgres(adminUrl.toString(), { max: 1 })
try {
  const existing =
    await client`SELECT 1 FROM pg_database WHERE datname = ${testName}`
  if (!existing.length) await client`CREATE DATABASE ${client(testName)}`
  console.log('Dedicated test database is ready.')
} finally {
  await client.end()
}
