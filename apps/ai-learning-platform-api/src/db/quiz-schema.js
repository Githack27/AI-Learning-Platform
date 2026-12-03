import { sql } from 'drizzle-orm'
import {
  pgTable,
  uuid,
  date,
  text,
  smallint,
  integer,
  timestamp,
  jsonb,
  uniqueIndex,
  index,
} from 'drizzle-orm/pg-core'
import {
  users,
  educationBoards,
  schoolClasses,
  schoolGroups,
} from './schema.js'
const time = () => timestamp({ withTimezone: true })
export const sharedQuizzes = pgTable(
  'shared_quizzes',
  {
    id: uuid().primaryKey(),
    day: date().notNull(),
    month: date().generatedAlwaysAs(
      sql`date_trunc('month', day::timestamp)::date`,
    ),
    status: text().notNull().default('DRAFT'),
    opens_at: time().notNull().defaultNow(),
    cohort_key: text().notNull(),
    board_id: smallint()
      .notNull()
      .references(() => educationBoards.id),
    class_id: smallint()
      .notNull()
      .references(() => schoolClasses.id),
    group_id: smallint().references(() => schoolGroups.id),
    title: text().notNull(),
    paper_cipher: text().notNull(),
    question_count: integer().notNull(),
    duration_seconds: integer().notNull().default(900),
    closes_at: time().notNull(),
    created_at: time().notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex('shared_quizzes_cohort_day').on(t.day, t.cohort_key),
    uniqueIndex('shared_quizzes_published_month')
      .on(t.month, t.cohort_key)
      .where(sql`${t.status} = 'PUBLISHED'`),
  ],
)
export const quizAttempts = pgTable(
  'quiz_attempts',
  {
    id: uuid().primaryKey(),
    quiz_id: uuid()
      .notNull()
      .references(() => sharedQuizzes.id),
    user_id: uuid()
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    day: date().notNull(),
    month: date().generatedAlwaysAs(
      sql`date_trunc('month', day::timestamp)::date`,
    ),
    voided_at: time(),
    status: text().notNull().default('ACTIVE'),
    access_hash: text().notNull(),
    session_hash: text().notNull(),
    question_order: jsonb().notNull(),
    answers: jsonb().notNull().default({}),
    seq: integer().notNull().default(0),
    started_at: time().notNull().defaultNow(),
    deadline: time().notNull(),
    lease_expires_at: time().notNull(),
    finished_at: time(),
    points: integer().notNull().default(0),
    correct: integer().notNull().default(0),
    elapsed_ms: integer().notNull().default(0),
    end_reason: text(),
    published_at: time(),
  },
  (t) => [
    uniqueIndex('quiz_attempts_user_month')
      .on(t.user_id, t.month)
      .where(sql`${t.voided_at} IS NULL`),
    uniqueIndex('quiz_attempts_user_day').on(t.user_id, t.day),
    uniqueIndex('quiz_attempts_user_quiz').on(t.user_id, t.quiz_id),
    index('quiz_attempts_quiz').on(t.quiz_id),
  ],
)
