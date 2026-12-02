import { buildApp } from './app.js'
import { connectDatabase } from './db/client.js'
import Redis from 'ioredis'
import { createLogger } from './logging/logger.js'

const logger = createLogger()
const { db, client } = connectDatabase(undefined, {
  onnotice: (notice) => logger.debug({ code: notice.code }, notice.message),
})
const redis = process.env.REDIS_URL
  ? new Redis(process.env.REDIS_URL, {
      lazyConnect: true,
      connectTimeout: 3000,
      maxRetriesPerRequest: 1,
      enableOfflineQueue: false,
      retryStrategy: (attempt) => Math.min(attempt * 250, 5000),
    })
  : undefined
// Trust exactly the immediate container proxy; it overwrites forwarding headers.
const app = buildApp({
  homeworkWorker: true,
  db,
  rateLimitRedis: redis,
  trustProxy: process.env.TRUST_PROXY_HOPS === '1' ? 1 : false,
  loggerInstance: logger,
})
app.addHook('onClose', async () => client.end())
if (redis) {
  redis.on('error', () => app.log.warn('Redis connection is unavailable'))
  app.addHook('onClose', async () => redis.disconnect())
}

for (const signal of ['SIGINT', 'SIGTERM']) {
  process.once(signal, async () => {
    try {
      app.log.info({ signal }, 'Stopping API')
      await app.close()
      app.log.info('API stopped')
    } catch (error) {
      app.log.error(error)
      process.exitCode = 1
    }
  })
}

try {
  if (redis) {
    await redis.connect()
    await redis.ping()
  }
  await app.listen({
    host: process.env.HOST || '127.0.0.1',
    port: Number(process.env.PORT || 3000),
  })
} catch (error) {
  app.log.error(error)
  await app.close()
  process.exitCode = 1
}
