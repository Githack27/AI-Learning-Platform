import { Queue } from 'bullmq'
import Redis from 'ioredis'
export const queueName = 'knowledge-ingestion'
export function queueConnection({ worker = false } = {}) {
  if (!process.env.REDIS_URL) throw new Error('Knowledge jobs require Redis.')
  const connection = new Redis(process.env.REDIS_URL, {
    maxRetriesPerRequest: worker ? null : 1,
    ...(worker ? {} : { commandTimeout: 5000, enableOfflineQueue: false }),
    enableReadyCheck: false,
    connectTimeout: 3000,
  })
  connection.on('error', () => {})
  return connection
}
export function createKnowledgeQueue() {
  const connection = queueConnection()
  const queue = new Queue(queueName, {
    connection,
    defaultJobOptions: {
      attempts: 3,
      backoff: { type: 'exponential', delay: 3000 },
      removeOnComplete: 100,
      removeOnFail: 100,
    },
  })
  queue.on('error', () => {})
  return {
    queue,
    async close() {
      await queue.close()
      connection.disconnect()
    },
  }
}
