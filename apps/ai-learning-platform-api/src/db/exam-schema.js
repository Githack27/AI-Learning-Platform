import { sql } from 'drizzle-orm'
import {
  pgTable,
  uuid,
  text,
  integer,
  jsonb,
  timestamp,
  unique,
  index,
  uniqueIndex,
} from 'drizzle-orm/pg-core'
import { users } from './schema.js'
import { chatTurns } from './assistant-schema.js'

const time = () => timestamp({ withTimezone: true })
export const learningExams = pgTable(
  'learning_exams',
  {
    id: uuid().primaryKey().defaultRandom(),
    user_id: uuid()
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    milestone_key: text().notNull(),
    kind: text().notNull(),
    subject: text().notNull(),
    turn_id: uuid().references(() => chatTurns.id, { onDelete: 'set null' }),
    coverage: jsonb().notNull(),
    status: text().notNull().default('GENERATING'),
    title: text(),
    minutes: integer(),
    question_count: integer(),
    paper_cipher: text(),
    next_job_at: time(),
    job_token: uuid(),
    retries: integer().notNull().default(0),
    session_hash: text(),
    access_hash: text(),
    deadline: time(),
    camera_until: time(),
    last_frame_hash: text(),
    camera_seq: integer().notNull().default(0),
    signal: text(),
    signal_since: time(),
    answers_cipher: text(),
    answer_seq: integer().notNull().default(0),
    warnings: integer().notNull().default(0),
    incidents: jsonb().notNull().default([]),
    last_warning_at: time(),
    end_reason: text(),
    finished_at: time(),
    result: jsonb(),
    published_at: time(),
    created_at: time().notNull().defaultNow(),
  },
  (t) => [
    unique().on(t.user_id, t.milestone_key),
    index('exam_owner_listing').on(t.user_id, t.created_at.desc()),
    uniqueIndex('exam_one_active')
      .on(t.user_id)
      .where(sql`${t.status}='ACTIVE'`),
    index('exam_due_generation')
      .on(t.next_job_at)
      .where(sql`${t.status}='GENERATING'`),
    index('exam_active_expiry')
      .on(t.camera_until, t.deadline)
      .where(sql`${t.status}='ACTIVE'`),
  ],
)
