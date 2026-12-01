import { sql } from 'drizzle-orm'
import {
  pgTable,
  uuid,
  text,
  varchar,
  boolean,
  timestamp,
  integer,
  jsonb,
  numeric,
  primaryKey,
  uniqueIndex,
  index,
  check,
  customType,
} from 'drizzle-orm/pg-core'
import { users, learnerProfiles } from './schema.js'

const id = () => uuid().primaryKey().defaultRandom()
const created = () => timestamp({ withTimezone: true }).notNull().defaultNow()
const userRef = () =>
  uuid().references(() => users.id, { onDelete: 'set null' })
const profileRef = () =>
  uuid().references(() => learnerProfiles.id, { onDelete: 'cascade' })
const visibilityCheck = (t, name) =>
  check(
    `${name}_visibility_check`,
    sql`${t.visibility} IN ('GLOBAL','PRIVATE','SHARED') AND (${t.visibility} = 'GLOBAL' OR ${t.owner_learner_profile_id} IS NOT NULL)`,
  )
export const knowledgeSources = pgTable('knowledge_sources', {
  id: id(),
  name: text().notNull(),
  source_url: text().notNull().unique(),
  source_type: varchar({ length: 40 }).notNull(),
  provider: text(),
  allowed_hosts: jsonb().notNull().default([]),
  board_codes: jsonb().notNull().default([]),
  access_mode: text().notNull().default('LINK_ONLY'),
  license_name: text(),
  license_url: text(),
  credibility_status: text().notNull().default('CANDIDATE'),
  is_active: boolean().notNull().default(true),
  created_at: created(),
})
export const discoveryResults = pgTable(
  'discovery_results',
  {
    id: id(),
    query: text().notNull(),
    query_key: varchar({ length: 64 }).notNull(),
    criteria: jsonb().notNull(),
    search_provider: text().notNull(),
    result_title: text().notNull(),
    result_url: text().notNull(),
    result_domain: text().notNull(),
    result_snippet: text(),
    detected_content_type: text(),
    relevance_score: numeric(),
    credibility_score: numeric(),
    source_id: uuid().references(() => knowledgeSources.id),
    verification_status: text().notNull().default('CANDIDATE'),
    metadata: jsonb().notNull().default({}),
    discovered_at: created(),
  },
  (t) => [uniqueIndex('discovery_query_url_idx').on(t.query_key, t.result_url)],
)
export const sourceDocuments = pgTable(
  'source_documents',
  {
    id: id(),
    source_id: uuid().references(() => knowledgeSources.id),
    title: text().notNull(),
    document_type: text().notNull(),
    source_url: text(),
    original_filename: text(),
    storage_key: text(),
    mime_type: text(),
    version_label: text(),
    checksum: text(),
    published_at: text(),
    visibility: text().notNull().default('PRIVATE'),
    owner_learner_profile_id: profileRef(),
    uploaded_by: userRef(),
    status: text().notNull().default('DRAFT'),
    extraction: jsonb(),
    classification: jsonb(),
    warnings: jsonb().notNull().default([]),
    created_at: created(),
  },
  (t) => [
    visibilityCheck(t, 'source_documents'),
    index('document_owner_idx').on(t.owner_learner_profile_id),
    uniqueIndex('document_storage_idx').on(t.storage_key),
  ],
)
export const ingestionJobs = pgTable(
  'ingestion_jobs',
  {
    id: id(),
    document_id: uuid().references(() => sourceDocuments.id),
    discovery_result_id: uuid().references(() => discoveryResults.id),
    requested_by: userRef(),
    kind: text().notNull(),
    criteria: jsonb().notNull().default({}),
    status: text().notNull().default('PENDING'),
    processing_stage: text().notNull().default('QUEUED'),
    retry_count: integer().notNull().default(0),
    error_message: text(),
    started_at: timestamp({ withTimezone: true }),
    completed_at: timestamp({ withTimezone: true }),
    created_at: created(),
  },
  (t) => [index('ingestion_pending_idx').on(t.status, t.created_at)],
)
export const curriculumPrograms = pgTable('curriculum_programs', {
  id: id(),
  name: text().notNull(),
  code: text().notNull().unique(),
  country_code: varchar({ length: 2 }).notNull().default('IN'),
  state: text(),
  board_type: text(),
  is_active: boolean().notNull().default(true),
})
export const curriculumVersions = pgTable(
  'curriculum_versions',
  {
    id: id(),
    program_id: uuid()
      .notNull()
      .references(() => curriculumPrograms.id),
    education_level: text().notNull().default('SCHOOL'),
    grade: text().notNull(),
    academic_year: text().notNull(),
    medium: text().notNull(),
    version_label: text().notNull(),
    source_document_id: uuid().references(() => sourceDocuments.id),
    status: text().notNull().default('DRAFT'),
    effective_from: text(),
    effective_until: text(),
    approved_at: timestamp({ withTimezone: true }),
    created_at: created(),
  },
  (t) => [
    uniqueIndex('curriculum_identity_idx').on(
      t.program_id,
      t.grade,
      t.academic_year,
      t.medium,
      t.version_label,
    ),
  ],
)
export const curriculumNodes = pgTable(
  'curriculum_nodes',
  {
    id: id(),
    curriculum_version_id: uuid()
      .notNull()
      .references(() => curriculumVersions.id),
    parent_id: uuid().references(() => curriculumNodes.id),
    node_type: text().notNull(),
    title: text().notNull(),
    description: text(),
    display_order: integer().notNull().default(0),
    source_document_id: uuid().references(() => sourceDocuments.id),
    source_page_number: integer(),
  },
  (t) => [index('curriculum_nodes_version_idx').on(t.curriculum_version_id)],
)
export const knowledgeDomains = pgTable('knowledge_domains', {
  id: id(),
  name: text().notNull().unique(),
  description: text(),
})
export const knowledgeSubjects = pgTable(
  'knowledge_subjects',
  {
    id: id(),
    domain_id: uuid().references(() => knowledgeDomains.id),
    name: text().notNull(),
    description: text(),
  },
  (t) => [uniqueIndex('knowledge_subject_name_idx').on(t.domain_id, t.name)],
)
export const knowledgeTopics = pgTable('knowledge_topics', {
  id: id(),
  subject_id: uuid()
    .notNull()
    .references(() => knowledgeSubjects.id),
  parent_topic_id: uuid().references(() => knowledgeTopics.id),
  canonical_key: text().notNull().unique(),
  name: text().notNull(),
  description: text(),
  difficulty_level: text(),
  status: text().notNull().default('APPROVED'),
  created_at: created(),
})
export const curriculumTopicMappings = pgTable(
  'curriculum_topic_mappings',
  {
    curriculum_node_id: uuid()
      .notNull()
      .references(() => curriculumNodes.id),
    knowledge_topic_id: uuid()
      .notNull()
      .references(() => knowledgeTopics.id),
    mapping_type: text().notNull().default('EXACT'),
    confidence: numeric(),
    reviewed_at: timestamp({ withTimezone: true }),
  },
  (t) => [
    primaryKey({ columns: [t.curriculum_node_id, t.knowledge_topic_id] }),
  ],
)
export const knowledgeTopicRelations = pgTable(
  'knowledge_topic_relations',
  {
    source_topic_id: uuid()
      .notNull()
      .references(() => knowledgeTopics.id),
    target_topic_id: uuid()
      .notNull()
      .references(() => knowledgeTopics.id),
    relation_type: text().notNull(),
  },
  (t) => [
    primaryKey({
      columns: [t.source_topic_id, t.target_topic_id, t.relation_type],
    }),
  ],
)
export const learningResources = pgTable(
  'learning_resources',
  {
    id: id(),
    title: text().notNull(),
    description: text(),
    metadata: jsonb().notNull().default({}),
    resource_type: text().notNull(),
    source_document_id: uuid().references(() => sourceDocuments.id),
    source_id: uuid().references(() => knowledgeSources.id),
    external_url: text(),
    language_code: text(),
    difficulty_level: text(),
    license_name: text(),
    board_code: text(),
    grade: text(),
    academic_year: text(),
    subject: text(),
    is_portal: boolean().notNull().default(false),
    visibility: text().notNull().default('PRIVATE'),
    owner_learner_profile_id: profileRef(),
    status: text().notNull().default('DRAFT'),
    approved_by: userRef(),
    approved_at: timestamp({ withTimezone: true }),
    created_at: created(),
  },
  (t) => [
    visibilityCheck(t, 'learning_resources'),
    index('resources_curriculum_idx').on(
      t.board_code,
      t.grade,
      t.academic_year,
      t.status,
    ),
    uniqueIndex('resource_official_link_idx')
      .on(
        t.external_url,
        t.board_code,
        t.grade,
        t.academic_year,
        t.language_code,
      )
      .where(sql`${t.source_document_id} IS NULL`),
  ],
)
// Shared curriculum catalogue identity. No user ID is part of the cache key.
export const textbookCatalogs = pgTable('textbook_catalogs', {
  cache_key: varchar({ length: 64 }).primaryKey(),
  criteria: jsonb().notNull(),
  status: text().notNull().default('PENDING'),
  job_id: uuid().references(() => ingestionJobs.id),
  resource_count: integer().notNull().default(0),
  checked_at: timestamp({ withTimezone: true }),
  refresh_after: timestamp({ withTimezone: true }),
  error_message: text(),
  updated_at: created(),
})
export const resourceFiles = pgTable(
  'resource_files',
  {
    id: id(),
    resource_id: uuid()
      .notNull()
      .references(() => learningResources.id, { onDelete: 'cascade' }),
    source_url: text().notNull(),
    position: integer().notNull(),
    title: text().notNull(),
    document_id: uuid().references(() => sourceDocuments.id),
    job_id: uuid().references(() => ingestionJobs.id),
    status: text().notNull().default('PENDING'),
    error_message: text(),
    updated_at: created(),
  },
  (t) => [
    uniqueIndex('resource_files_resource_id_source_url_key').on(
      t.resource_id,
      t.source_url,
    ),
    uniqueIndex('resource_files_resource_id_position_key').on(
      t.resource_id,
      t.position,
    ),
    index('resource_files_document_idx').on(t.document_id),
  ],
)
export const documentDigests = pgTable('document_digests', {
  document_id: uuid()
    .primaryKey()
    .references(() => sourceDocuments.id, { onDelete: 'cascade' }),
  checksum: text().notNull(),
  overview: text().notNull(),
  coverage: jsonb().notNull(),
  created_at: created(),
})
export const resourceTopicMappings = pgTable(
  'resource_topic_mappings',
  {
    resource_id: uuid()
      .notNull()
      .references(() => learningResources.id),
    topic_id: uuid()
      .notNull()
      .references(() => knowledgeTopics.id),
    relevance_score: numeric(),
  },
  (t) => [primaryKey({ columns: [t.resource_id, t.topic_id] })],
)
const tsvector = customType({ dataType: () => 'tsvector' })
export const knowledgeChunks = pgTable(
  'knowledge_chunks',
  {
    id: id(),
    document_id: uuid()
      .notNull()
      .references(() => sourceDocuments.id),
    topic_id: uuid().references(() => knowledgeTopics.id),
    chunk_content: text().notNull(),
    chunk_index: integer().notNull(),
    page_number: integer(),
    metadata: jsonb().notNull().default({}),
    search_vector: tsvector().generatedAlwaysAs(
      sql`to_tsvector('simple', chunk_content)`,
    ),
    created_at: created(),
  },
  (t) => [
    uniqueIndex('chunks_document_index_idx').on(t.document_id, t.chunk_index),
    index('chunks_search_idx').using('gin', t.search_vector),
  ],
)
export const documentShares = pgTable(
  'document_shares',
  {
    document_id: uuid()
      .notNull()
      .references(() => sourceDocuments.id),
    learner_profile_id: uuid()
      .notNull()
      .references(() => learnerProfiles.id, { onDelete: 'cascade' }),
  },
  (t) => [primaryKey({ columns: [t.document_id, t.learner_profile_id] })],
)
export const learnerCurriculumEnrollments = pgTable(
  'learner_curriculum_enrollments',
  {
    learner_profile_id: uuid()
      .notNull()
      .references(() => learnerProfiles.id, { onDelete: 'cascade' }),
    curriculum_version_id: uuid()
      .notNull()
      .references(() => curriculumVersions.id),
    is_primary: boolean().notNull().default(false),
    enrolled_at: created(),
  },
  (t) => [
    primaryKey({ columns: [t.learner_profile_id, t.curriculum_version_id] }),
  ],
)
export const learnerTopicGoals = pgTable('learner_topic_goals', {
  id: id(),
  learner_profile_id: profileRef().notNull(),
  topic_id: uuid()
    .notNull()
    .references(() => knowledgeTopics.id),
  goal_type: text().notNull(),
  target_date: text(),
  priority: integer().notNull().default(3),
})
export const learnerTopicProgress = pgTable(
  'learner_topic_progress',
  {
    learner_profile_id: profileRef().notNull(),
    topic_id: uuid()
      .notNull()
      .references(() => knowledgeTopics.id),
    mastery_level: numeric(),
    status: text().notNull(),
    last_activity_at: timestamp({ withTimezone: true }),
    updated_at: created(),
  },
  (t) => [primaryKey({ columns: [t.learner_profile_id, t.topic_id] })],
)
export const knowledgeReviews = pgTable('knowledge_reviews', {
  id: id(),
  document_id: uuid().references(() => sourceDocuments.id),
  resource_id: uuid().references(() => learningResources.id),
  reviewer_id: userRef(),
  decision: text().notNull(),
  notes: text(),
  snapshot: jsonb().notNull(),
  created_at: created(),
})
