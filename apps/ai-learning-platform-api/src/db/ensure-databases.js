import postgres from 'postgres'
import { fileURLToPath } from 'node:url'
import { resolve } from 'node:path'
import { createLogger } from '../logging/logger.js'

export function sqlLiteral(value) {
  if (String(value).includes('\0'))
    throw new Error('Database credentials cannot contain null bytes.')
  return `E'${String(value).replaceAll('\\', '\\\\').replaceAll("'", "''")}'`
}

// Runs for existing volumes too; entrypoint init scripts alone only handle new volumes.
export async function ensureDatabases({
  databaseUrl,
  password,
  databaseName = 'litellm',
  roleName = 'litellm',
}) {
  if (!password) throw new Error('LITELLM_DB_PASSWORD is required.')
  const url = new URL(databaseUrl)
  const appDatabase = decodeURIComponent(url.pathname.slice(1))
  const appRole = decodeURIComponent(url.username)
  if (!appDatabase || appDatabase === databaseName || appRole === roleName)
    throw new Error(
      'Application and LiteLLM database/role names must be different.',
    )
  url.pathname = '/postgres'
  const client = postgres(url.toString(), { max: 1, onnotice: () => {} })
  try {
    const [role] =
      await client`SELECT 1 FROM pg_roles WHERE rolname = ${roleName}`
    if (!role) await client`CREATE ROLE ${client(roleName)}`
    // Passwords must be SQL literals in ALTER ROLE, not positional parameters.
    await client`ALTER ROLE ${client(roleName)} WITH LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION CONNECTION LIMIT 20 PASSWORD ${client.unsafe(sqlLiteral(password))}`
    const [existing] =
      await client`SELECT pg_get_userbyid(datdba) AS owner FROM pg_database WHERE datname = ${databaseName}`
    if (existing && existing.owner !== roleName)
      throw new Error(
        'The LiteLLM database already exists with a different owner.',
      )
    if (!existing)
      await client`CREATE DATABASE ${client(databaseName)} OWNER ${client(roleName)}`
    await client`REVOKE ALL PRIVILEGES ON DATABASE ${client(databaseName)} FROM PUBLIC`
    await client`GRANT CONNECT ON DATABASE ${client(databaseName)} TO ${client(roleName)}`
    await client`REVOKE CONNECT ON DATABASE ${client(appDatabase)} FROM PUBLIC`
    return { application: appDatabase, litellm: databaseName, role: roleName }
  } finally {
    await client.end()
  }
}

if (
  process.argv[1] &&
  resolve(process.argv[1]) === fileURLToPath(import.meta.url)
) {
  const logger = createLogger({ processName: 'ed-db-init' })
  try {
    const databases = await ensureDatabases({
      databaseUrl: process.env.DATABASE_URL,
      password: process.env.LITELLM_DB_PASSWORD,
    })
    logger.info(
      databases,
      'Application and LiteLLM databases are ready in the shared PostgreSQL instance.',
    )
  } catch (error) {
    logger.error({ err: error }, 'Shared database initialization failed.')
    process.exitCode = 1
  }
}
