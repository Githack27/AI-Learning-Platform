import { sql } from 'drizzle-orm'
import {
  pgTable,
  date,
  jsonb,
  uuid,
  smallint,
  text,
  timestamp,
  primaryKey,
  check,
} from 'drizzle-orm/pg-core'
import { users } from './schema.js'

export const dailyPuzzles = pgTable('daily_puzzles', {
  day: date({ mode: 'string' }).primaryKey(),
  content: jsonb().notNull(),
  created_at: timestamp({ withTimezone: true }).notNull().defaultNow(),
})
export const puzzleProgress = pgTable(
  'daily_puzzle_progress',
  {
    user_id: uuid()
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    day: date({ mode: 'string' })
      .notNull()
      .references(() => dailyPuzzles.day),
    status: text().notNull().default('IN_PROGRESS'),
    attempts: smallint().notNull().default(0),
    hints_used: smallint().notNull().default(0),
    last_answer: text(),
    actions: jsonb().notNull().default([]),
    completed_at: timestamp({ withTimezone: true }),
  },
  (t) => [
    primaryKey({ columns: [t.user_id, t.day] }),
    check(
      'puzzle_progress_status',
      sql`${t.status} IN ('IN_PROGRESS', 'SOLVED', 'REVEALED', 'EXHAUSTED')`,
    ),
    check('puzzle_progress_attempts', sql`${t.attempts} BETWEEN 0 AND 3`),
    check('puzzle_progress_hints', sql`${t.hints_used} BETWEEN 0 AND 2`),
  ],
)
