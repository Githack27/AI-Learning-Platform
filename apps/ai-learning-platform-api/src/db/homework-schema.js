import {
  pgTable,
  uuid,
  jsonb,
  text,
  integer,
  timestamp,
  index,
  check,
} from 'drizzle-orm/pg-core'
import { sql } from 'drizzle-orm'
import { users } from './schema.js'
import { chatTurns } from './assistant-schema.js'
const time = () => timestamp({ withTimezone: true })
export const homework = pgTable(
  'homework',
  {
    id: uuid().primaryKey().defaultRandom(),
    user_id: uuid()
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    turn_id: uuid()
      .unique()
      .references(() => chatTurns.id, { onDelete: 'set null' }),
    content: jsonb().notNull(),
    key_cipher: text().notNull(),
    status: text().notNull().default('ready'),
    response: jsonb().notNull().default({}),
    version: integer().notNull().default(0),
    score: integer(),
    feedback: jsonb(),
    grading_usage: jsonb(),
    submission_id: uuid(),
    grading_started_at: time(),
    submitted_at: time(),
    created_at: time().notNull().defaultNow(),
    due_at: time().notNull(),
    notified_at: time(),
  },
  (t) => [
    index('homework_owner_created').on(t.user_id, t.created_at),
    index('homework_owner_due').on(t.user_id, t.due_at),
    check(
      'homework_status',
      sql`${t.status} IN ('ready','draft','grading','submitted')`,
    ),
    check('homework_score', sql`${t.score} BETWEEN 0 AND 100`),
  ],
)
export const homeworkJobs = pgTable(
  'homework_jobs',
  {
    turn_id: uuid()
      .primaryKey()
      .references(() => chatTurns.id, { onDelete: 'cascade' }),
    status: text().notNull().default('PENDING'),
    attempts: integer().notNull().default(0),
    available_at: time().notNull().defaultNow(),
    locked_until: time(),
    lease_token: uuid(),
  },
  (t) => [index('homework_jobs_available').on(t.status, t.available_at)],
)
export const homeworkReminders = pgTable('homework_reminders', {
  user_id: uuid()
    .primaryKey()
    .references(() => users.id, { onDelete: 'cascade' }),
  last_at: time(),
})
