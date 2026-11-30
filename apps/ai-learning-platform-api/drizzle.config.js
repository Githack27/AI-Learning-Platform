import { defineConfig } from 'drizzle-kit'

export default defineConfig({
  dialect: 'postgresql',
  schema: [
    './src/db/schema.js',
    './src/db/knowledge-schema.js',
    './src/db/assistant-schema.js',
  ],
  out: './drizzle',
  dbCredentials: { url: process.env.DATABASE_URL || '' },
})
