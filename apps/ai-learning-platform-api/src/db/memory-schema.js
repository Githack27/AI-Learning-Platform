import { sql } from 'drizzle-orm'
import {
  pgTable,
  uuid,
  text,
  jsonb,
  integer,
  timestamp,
  uniqueIndex,
  index,
  customType,
} from 'drizzle-orm/pg-core'
import { users } from './schema.js'
import { chatTurns, chatConversations } from './assistant-schema.js'
const tsvector = customType({ dataType: () => 'tsvector' })
const time = () => timestamp({ withTimezone: true })
export const learningEpisodes = pgTable(
  'learning_episodes',
  {
    id: uuid().primaryKey().defaultRandom(),
    user_id: uuid()
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    turn_id: uuid()
      .notNull()
      .references(() => chatTurns.id, { onDelete: 'cascade' }),
    topic_key: text().notNull(),
    search_vector: tsvector().generatedAlwaysAs(
      sql`to_tsvector('english',coalesce(content->>'subject','') || ' ' || coalesce(content->>'chapter','') || ' ' || coalesce(content->>'lesson','') || ' ' || coalesce(content->>'summary',''))`,
    ),
    content: jsonb().notNull(),
    created_at: time().notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex('learning_episode_turn_topic').on(t.turn_id, t.topic_key),
    index('learning_episodes_search').using('gin', t.search_vector),
    index('learning_episodes_owner_topic').on(t.user_id, t.topic_key),
  ],
)
export const conversationMemoryJobs = pgTable(
  'conversation_memory_jobs',
  {
    conversation_id: uuid()
      .primaryKey()
      .references(() => chatConversations.id, { onDelete: 'cascade' }),
    through_at: time(),
    through_id: uuid(),
    segment_offset: integer().notNull().default(0),
    status: text().notNull().default('PENDING'),
    attempts: integer().notNull().default(0),
    available_at: time().notNull().defaultNow(),
    locked_until: time(),
    lease_token: uuid(),
  },
  (t) => [
    index('conversation_memory_jobs_available').on(t.status, t.available_at),
  ],
)
