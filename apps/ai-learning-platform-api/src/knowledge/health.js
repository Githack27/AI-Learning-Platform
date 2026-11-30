import Redis from 'ioredis'
const redis = new Redis(process.env.REDIS_URL, {
  lazyConnect: true,
  maxRetriesPerRequest: 1,
  connectTimeout: 2000,
  commandTimeout: 2000,
  enableOfflineQueue: false,
})
redis.on('error', () => {})
try {
  await redis.connect()
  const heartbeat = Number(await redis.get('knowledge-worker:heartbeat'))
  process.exitCode = Date.now() - heartbeat < 90000 ? 0 : 1
} catch {
  process.exitCode = 1
} finally {
  redis.disconnect()
}
