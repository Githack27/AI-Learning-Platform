import { createHash } from 'node:crypto'
import { seal, unseal } from './secrets.js'
export const hash = (value) =>
  createHash('sha256')
    .update(typeof value === 'string' ? value : JSON.stringify(value))
    .digest('hex')
// Bound only our disposable cache entries. BullMQ shares Redis and must never be evicted.
const boundedWrite = `
redis.call('ZREM',KEYS[1],KEYS[2])
while redis.call('ZCARD',KEYS[1]) >= tonumber(ARGV[4]) do
  local oldest=redis.call('ZPOPMIN',KEYS[1],1)
  if oldest[1] then redis.call('DEL',oldest[1]) else break end
end
redis.call('SET',KEYS[2],ARGV[1],'EX',ARGV[2])
redis.call('ZADD',KEYS[1],ARGV[3],KEYS[2])
return 1`
export function assistantCache(
  redis,
  { namespace = 'assistant:', maxKeys = 96 } = {},
) {
  return {
    async get(key, { userId } = {}) {
      if (!redis) return null
      try {
        const value = await redis.get(namespace + key)
        return value
          ? JSON.parse(userId ? unseal(value, userId, 'cache:' + key) : value)
          : null
      } catch {
        return null
      }
    },
    async put(key, value, ttl = 300, { userId } = {}) {
      if (!redis) return
      try {
        const json = JSON.stringify(value)
        if (Buffer.byteLength(json) > 256 * 1024) return
        const storedValue = userId ? seal(json, userId, 'cache:' + key) : json
        if (Buffer.byteLength(storedValue) > 256 * 1024) return
        // 96 entries × 256 KiB caps cached values at 24 MiB, in addition to their TTLs.
        await redis.eval(
          boundedWrite,
          2,
          namespace + 'cache:index',
          namespace + key,
          storedValue,
          ttl,
          Date.now(),
          maxKeys,
        )
      } catch {
        /* Database remains authoritative if Redis is unavailable. */
      }
    },
    async remove(key) {
      try {
        await redis?.del(namespace + key)
      } catch {}
    },
  }
}
