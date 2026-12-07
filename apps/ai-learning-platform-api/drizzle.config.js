import { defineConfig } from 'drizzle-kit'

export default defineConfig({
  dialect: 'postgresql',
  schema: [
    './src/db/schema.js',
    './src/db/knowledge-schema.js',
    './src/db/assistant-schema.js',
    './src/db/puzzle-schema.js',
    './src/db/homework-schema.js',
    './src/teachers/tasks/schema.js',
    './src/db/assessment-schema.js',
    './src/db/memory-schema.js',
    './src/db/notes-schema.js',
    './src/db/quiz-schema.js',
    './src/db/exam-schema.js',
    './src/db/coding-schema.js',
  ],
  out: './drizzle',
  dbCredentials: { url: process.env.DATABASE_URL || '' },
})
