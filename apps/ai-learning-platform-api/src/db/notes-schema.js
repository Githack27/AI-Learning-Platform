import { sql } from 'drizzle-orm'
import {
  pgTable,
  uuid,
  text,
  integer,
  timestamp,
  index,
  check,
  customType,
} from 'drizzle-orm/pg-core'
import { users } from './schema.js'
const tsvector = customType({ dataType: () => 'tsvector' })
export const learnerNotes = pgTable(
  'learner_notes',
  {
    id: uuid().primaryKey(),
    user_id: uuid()
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    title: text().notNull(),
    topic: text().notNull().default(''),
    format: text().notNull().default('txt'),
    revision: uuid().notNull(),
    bytes: integer().notNull(),
    excerpt: text().notNull().default(''),
    search_vector: tsvector().notNull(),
    created_at: timestamp({ withTimezone: true }).notNull().defaultNow(),
    updated_at: timestamp({ withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index('learner_notes_owner_updated').on(t.user_id, t.updated_at),
    index('learner_notes_search').using('gin', t.search_vector),
    check('learner_notes_format', sql`${t.format} IN ('txt','md')`),
    check('learner_notes_size', sql`${t.bytes} BETWEEN 0 AND 262144`),
  ],
)
