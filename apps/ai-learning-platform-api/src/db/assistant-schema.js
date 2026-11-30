import {
  pgTable,
  uuid,
  text,
  jsonb,
  integer,
  timestamp,
  primaryKey,
  index,
  boolean,
} from 'drizzle-orm/pg-core'
import { users } from './schema.js'
import { sourceDocuments } from './knowledge-schema.js'
const created = () => timestamp({ withTimezone: true }).notNull().defaultNow()
export const assistantSettings = pgTable('assistant_settings', {
  user_id: uuid()
    .primaryKey()
    .references(() => users.id, { onDelete: 'cascade' }),
  selected_provider: text(),
  selected_model: text(),
  custom_instructions: text().notNull().default(''),
  tavily_cipher: text(),
  revision: integer().notNull().default(1),
  updated_at: created(),
  include_private_documents: boolean().notNull().default(false),
})
export const assistantProviders = pgTable(
  'assistant_providers',
  {
    user_id: uuid()
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    provider: text().notNull(),
    key_cipher: text(),
    models: jsonb().notNull().default([]),
    credential_revision: uuid().notNull().defaultRandom(),
    models_fetched_at: created(),
  },
  (t) => [primaryKey({ columns: [t.user_id, t.provider] })],
)
export const chatConversations = pgTable(
  'chat_conversations',
  {
    id: uuid().primaryKey().defaultRandom(),
    user_id: uuid()
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    title: text().notNull(),
    memory: jsonb(),
    compacting: boolean().notNull().default(false),
    created_at: created(),
    updated_at: created(),
  },
  (t) => [
    index('chat_conversations_owner_updated_idx').on(t.user_id, t.updated_at),
  ],
)
export const chatTurns = pgTable(
  'chat_turns',
  {
    id: uuid().primaryKey(),
    conversation_id: uuid()
      .notNull()
      .references(() => chatConversations.id, { onDelete: 'cascade' }),
    status: text().notNull().default('PENDING'),
    user_content: text().notNull(),
    assistant_content: text(),
    provider: text().notNull(),
    model: text().notNull(),
    response_model: text(),
    usage: jsonb(),
    citations: jsonb().notNull().default([]),
    created_at: created(),
    completed_at: timestamp({ withTimezone: true }),
  },
  (t) => [
    index('chat_turns_conversation_created_idx').on(
      t.conversation_id,
      t.created_at,
    ),
  ],
)
export const documentSummaries = pgTable(
  'document_summaries',
  {
    document_id: uuid()
      .notNull()
      .references(() => sourceDocuments.id, { onDelete: 'cascade' }),
    user_id: uuid()
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    checksum: text(),
    overview: text().notNull(),
    method: text().notNull(),
    coverage: jsonb().notNull(),
    created_at: created(),
  },
  (t) => [primaryKey({ columns: [t.document_id, t.user_id] })],
)
