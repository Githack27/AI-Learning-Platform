import * as codingSchema from './coding-schema.js'
import * as quizSchema from './quiz-schema.js'
import * as examSchema from './exam-schema.js'
import postgres from 'postgres'
import { drizzle } from 'drizzle-orm/postgres-js'
import * as memorySchema from './memory-schema.js'
import * as notesSchema from './notes-schema.js'
import * as schema from './schema.js'
import * as knowledgeSchema from './knowledge-schema.js'
import * as assistantSchema from './assistant-schema.js'
import * as puzzleSchema from './puzzle-schema.js'
import * as assessmentSchema from './assessment-schema.js'
import * as homeworkSchema from './homework-schema.js'

export function connectDatabase(url = process.env.DATABASE_URL, options = {}) {
  if (!url)
    throw new Error(
      'DATABASE_URL is required. Copy .env.example to .env and start PostgreSQL first.',
    )
  const poolSize = Number(process.env.API_DB_POOL_SIZE || 8)
  if (!Number.isInteger(poolSize) || poolSize < 1 || poolSize > 50)
    throw new Error('API_DB_POOL_SIZE must be an integer from 1 to 50.')
  const client = postgres(url, {
    max: poolSize,
    idle_timeout: 20,
    connect_timeout: 10,
    ...options,
  })
  return {
    db: drizzle(client, {
      schema: {
        ...schema,
        ...knowledgeSchema,
        ...assistantSchema,
        ...puzzleSchema,
        ...homeworkSchema,
        ...assessmentSchema,
        ...memorySchema,
        ...notesSchema,
        ...quizSchema,
        ...codingSchema,
        ...examSchema,
      },
    }),
    client,
  }
}
