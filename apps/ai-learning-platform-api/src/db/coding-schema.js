import { sql } from 'drizzle-orm'
import {
  pgTable,
  uuid,
  timestamp,
  integer,
  smallint,
  boolean,
  text,
  jsonb,
  unique,
  foreignKey,
  primaryKey,
  index,
  uniqueIndex,
  check,
} from 'drizzle-orm/pg-core'
import { users } from './schema.js'

const instant = (name) => timestamp(name, { withTimezone: true })
const counter = (name) => integer(name).notNull().default(0)

export const codingSchedules = pgTable(
  'coding_schedules',
  {
    userId: uuid('user_id')
      .primaryKey()
      .references(() => users.id, { onDelete: 'cascade' }),
    nextDue: instant('next_due').notNull().defaultNow(),
    availableAt: instant('available_at').notNull().defaultNow(),
    leaseToken: uuid('lease_token'),
    failures: counter('failures'),
    published: boolean('published').notNull().default(false),
  },
  (t) => [index('coding_schedule_due').on(t.availableAt, t.nextDue)],
)
export const codingChallenges = pgTable(
  'coding_challenges',
  {
    id: uuid().primaryKey().defaultRandom(),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    startsAt: instant('starts_at').notNull(),
    endsAt: instant('ends_at').notNull(),
    level: smallint().notNull(),
    family: text().notNull(),
    publicProblem: jsonb('public_problem').notNull(),
    privateCipher: text('private_cipher').notNull(),
  },
  (t) => [
    unique('coding_weekly_family').on(t.userId, t.startsAt, t.family),
    unique().on(t.id, t.userId),
    check('coding_challenges_check', sql`${t.endsAt} > ${t.startsAt}`),
    check('coding_challenges_level_check', sql`${t.level} BETWEEN 0 AND 3`),
  ],
)
const challengeOwner = (t) =>
  foreignKey({
    columns: [t.challengeId, t.userId],
    foreignColumns: [codingChallenges.id, codingChallenges.userId],
  }).onDelete('cascade')
export const codingAttempts = pgTable(
  'coding_attempts',
  {
    id: uuid().primaryKey().defaultRandom(),
    userId: uuid('user_id').notNull(),
    challengeId: uuid('challenge_id').notNull(),
    requestId: uuid('request_id').notNull(),
    mode: text().notNull(),
    language: text().notNull(),
    sourceCipher: text('source_cipher'),
    state: text().notNull().default('queued'),
    availableAt: instant('available_at').notNull().defaultNow(),
    leaseToken: uuid('lease_token'),
    failures: counter('failures'),
    evidence: jsonb(),
    result: jsonb(),
    createdAt: instant('created_at').notNull().defaultNow(),
  },
  (t) => [
    challengeOwner(t),
    unique().on(t.userId, t.requestId),
    check('coding_attempts_mode_check', sql`${t.mode} IN ('run','submit')`),
    check(
      'coding_attempts_state_check',
      sql`${t.state} IN ('queued','working','done','error')`,
    ),
    uniqueIndex('coding_one_pending')
      .on(t.userId)
      .where(sql`${t.state} IN ('queued','working')`),
    index('coding_attempt_due')
      .on(t.availableAt)
      .where(sql`${t.state} IN ('queued','working')`),
    index('coding_attempt_history').on(
      t.userId,
      t.challengeId,
      t.createdAt.desc(),
    ),
  ],
)
export const codingProgress = pgTable(
  'coding_progress',
  {
    userId: uuid('user_id').notNull(),
    challengeId: uuid('challenge_id').notNull(),
    runs: counter('runs'),
    submissions: counter('submissions'),
    solved: boolean().notNull().default(false),
    bestScore: smallint('best_score').notNull().default(0),
    bestTimePoints: smallint('best_time_points').notNull().default(0),
    bestSpacePoints: smallint('best_space_points').notNull().default(0),
    updatedAt: instant('updated_at').notNull().defaultNow(),
  },
  (t) => [
    primaryKey({ columns: [t.userId, t.challengeId] }),
    challengeOwner(t),
  ],
)
