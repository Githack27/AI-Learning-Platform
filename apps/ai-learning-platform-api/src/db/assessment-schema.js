import {
  pgTable,
  uuid,
  text,
  jsonb,
  integer,
  timestamp,
  uniqueIndex,
  index,
  check,
} from 'drizzle-orm/pg-core'
import { sql } from 'drizzle-orm'
import { users } from './schema.js'
import { sourceDocuments } from './knowledge-schema.js'
import { chatTurns } from './assistant-schema.js'
const time = () => timestamp({ withTimezone: true })
export const learningChapters = pgTable(
  'learning_chapters',
  {
    id: uuid().primaryKey().defaultRandom(),
    user_id: uuid()
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    document_id: uuid()
      .notNull()
      .references(() => sourceDocuments.id),
    source_checksum: text().notNull(),
    plan: jsonb().notNull(),
    progress: jsonb().notNull().default({}),
    completed_at: time(),
    created_at: time().notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex('learning_chapter_identity').on(
      t.user_id,
      t.document_id,
      t.source_checksum,
    ),
  ],
)
export const assessments = pgTable(
  'assessments',
  {
    id: uuid().primaryKey().defaultRandom(),
    user_id: uuid()
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    chapter_id: uuid()
      .notNull()
      .references(() => learningChapters.id),
    turn_id: uuid().references(() => chatTurns.id, { onDelete: 'set null' }),
    content: jsonb().notNull(),
    key_cipher: text().notNull(),
    opened_at: time(),
    due_at: time().notNull(),
    created_at: time().notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex('assessment_once_per_chapter').on(t.chapter_id),
    index('assessment_owner_created').on(t.user_id, t.created_at),
  ],
)
export const assessmentSubmissions = pgTable(
  'assessment_submissions',
  {
    id: uuid().primaryKey(),
    assessment_id: uuid()
      .notNull()
      .references(() => assessments.id, { onDelete: 'cascade' }),
    status: text().notNull().default('queued'),
    attempt: integer().notNull(),
    filename: text().notNull(),
    byte_size: integer().notNull(),
    checksum: text().notNull(),
    storage_key: text().notNull(),
    transcript_cipher: text(),
    result: jsonb(),
    error: text(),
    created_at: time().notNull().defaultNow(),
    reviewed_at: time(),
  },
  (t) => [
    uniqueIndex('assessment_attempt').on(t.assessment_id, t.attempt),
    check(
      'assessment_submission_status',
      sql`${t.status} IN ('queued','processing','reviewed','needs_review','failed')`,
    ),
  ],
)
export const assessmentJobs = pgTable(
  'assessment_jobs',
  {
    id: uuid().primaryKey(),
    kind: text().notNull(),
    status: text().notNull().default('PENDING'),
    attempts: integer().notNull().default(0),
    available_at: time().notNull().defaultNow(),
    locked_until: time(),
    lease_token: uuid(),
  },
  (t) => [index('assessment_job_available').on(t.status, t.available_at)],
)
