import { sql } from 'drizzle-orm'
import {
  pgTable,
  uuid,
  varchar,
  text,
  smallint,
  integer,
  timestamp,
  primaryKey,
  index,
  check,
} from 'drizzle-orm/pg-core'
import { users, schoolClasses } from '../../db/schema.js'

const time = () => timestamp({ withTimezone: true })
export const teacherTasks = pgTable(
  'teacher_tasks',
  {
    id: uuid().primaryKey().defaultRandom(),
    teacher_id: uuid()
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    title: varchar({ length: 150 }).notNull(),
    instructions: text().notNull(),
    max_marks: smallint().notNull().default(100),
    standard_id: smallint().references(() => schoolClasses.id),
    due_at: time(),
    institute_key: text(),
    published_at: time(),
    version: integer().notNull().default(1),
    created_at: time().notNull().defaultNow(),
  },
  (t) => [
    index('teacher_tasks_author_idx').on(t.teacher_id, t.created_at.desc()),
    check('teacher_tasks_max_marks_check', sql`${t.max_marks} > 0`),
    index('teacher_tasks_audience_idx').on(
      t.institute_key,
      t.standard_id,
      t.published_at.desc(),
    ),
    check(
      'teacher_tasks_check',
      sql`${t.published_at} IS NULL OR nullif(${t.institute_key}, '') IS NOT NULL`,
    ),
  ],
)
export const teacherTaskSubmissions = pgTable(
  'teacher_task_submissions',
  {
    task_id: uuid()
      .notNull()
      .references(() => teacherTasks.id, { onDelete: 'cascade' }),
    student_id: uuid()
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    answer: text().notNull(),
    submitted_at: time().notNull().defaultNow(),
    score: smallint(),
    feedback: text(),
    reviewed_at: time(),
  },
  (t) => [
    primaryKey({ columns: [t.task_id, t.student_id] }),
    check(
      'teacher_task_submissions_score_check',
      sql`${t.score} >= 0`,
    ),
  ],
)
