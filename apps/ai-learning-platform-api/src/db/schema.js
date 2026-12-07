import { sql } from 'drizzle-orm'
import {
  pgTable,
  uuid,
  smallserial,
  smallint,
  varchar,
  text,
  boolean,
  timestamp,
  char,
  primaryKey,
  check,
  index,
  customType,
  foreignKey,
} from 'drizzle-orm/pg-core'

const citext = customType({ dataType: () => 'citext' })
const timestamps = () => ({
  created_at: timestamp({ withTimezone: true }).notNull().defaultNow(),
  updated_at: timestamp({ withTimezone: true }).notNull().defaultNow(),
})
const lookup = (name, length = 120) =>
  pgTable(name, {
    id: smallserial().primaryKey(),
    code: varchar({ length: 60 }).notNull().unique(),
    name: varchar({ length }).notNull(),
    is_active: boolean().notNull().default(true),
  })

export const userRoles = pgTable('user_roles', {
  code: varchar({ length: 30 }).primaryKey(),
  name: varchar({ length: 80 }).notNull(),
})
export const users = pgTable('users', {
  id: uuid().primaryKey().defaultRandom(),
  role_code: varchar({ length: 30 })
    .notNull()
    .default('STUDENT')
    .references(() => userRoles.code),
  first_name: varchar({ length: 100 }).notNull(),
  last_name: varchar({ length: 100 }),
  username: citext().notNull().unique(),
  email: citext().notNull().unique(),
  phone_number: varchar({ length: 20 }),
  password_hash: text().notNull(),
  is_email_verified: boolean().notNull().default(false),
  is_phone_verified: boolean().notNull().default(false),
  is_active: boolean().notNull().default(true),
  ...timestamps(),
})
export const learnerTypes = pgTable('learner_types', {
  id: smallserial().primaryKey(),
  code: varchar({ length: 30 }).notNull().unique(),
  name: varchar({ length: 80 }).notNull(),
  description: text(),
  is_active: boolean().notNull().default(true),
})
export const learnerProfiles = pgTable('learner_profiles', {
  id: uuid().primaryKey().defaultRandom(),
  user_id: uuid()
    .notNull()
    .unique()
    .references(() => users.id, { onDelete: 'cascade' }),
  learner_type_id: smallint().references(() => learnerTypes.id),
  profile_completed: boolean().notNull().default(false),
  onboarding_completed: boolean().notNull().default(false),
  ...timestamps(),
})
export const languages = lookup('languages', 80)
export const userPreferences = pgTable('user_preferences', {
  learner_profile_id: uuid()
    .primaryKey()
    .references(() => learnerProfiles.id, { onDelete: 'cascade' }),
  preferred_language_id: smallint().references(() => languages.id),
  timezone: varchar({ length: 100 }).notNull(),
  date_format: varchar({ length: 20 }).notNull().default('DD/MM/YYYY'),
  ...timestamps(),
})
export const educationBoards = pgTable('education_boards', {
  id: smallserial().primaryKey(),
  code: varchar({ length: 30 }).notNull().unique(),
  name: varchar({ length: 200 }).notNull(),
  country_code: char({ length: 2 }).notNull().default('IN'),
  wikidata_id: varchar({ length: 30 }).unique(),
  short_name: varchar({ length: 80 }),
  is_active: boolean().notNull().default(true),
  synced_at: timestamp({ withTimezone: true }),
})
export const teacherDetails = pgTable('teacher_details', {
  learner_profile_id: uuid()
    .primaryKey()
    .references(() => learnerProfiles.id, { onDelete: 'cascade' }),
  education_board_id: smallint()
    .notNull()
    .references(() => educationBoards.id),
  subject_id: smallint()
    .notNull()
    .references(() => subjects.id),
  institution_name: varchar({ length: 200 }),
})
export const schoolClasses = pgTable('school_classes', {
  id: smallserial().primaryKey(),
  code: varchar({ length: 20 }).notNull().unique(),
  name: varchar({ length: 50 }).notNull(),
  sort_order: smallint().notNull(),
  is_active: boolean().notNull().default(true),
})
export const institutions = pgTable(
  'institutions',
  {
    id: uuid().primaryKey().defaultRandom(),
    name: varchar({ length: 200 }).notNull(),
    institution_type: varchar({ length: 30 }).notNull(),
    country_code: char({ length: 2 }).notNull().default('IN'),
    state: varchar({ length: 100 }),
    city: varchar({ length: 100 }),
    website: text(),
    is_verified: boolean().notNull().default(false),
    created_at: timestamp({ withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index('institution_search_idx').on(t.institution_type, t.name)],
)
export const degreeTypes = pgTable('degree_types', {
  id: smallserial().primaryKey(),
  code: varchar({ length: 30 }).notNull().unique(),
  name: varchar({ length: 120 }).notNull(),
  education_level: varchar({ length: 30 }),
  is_active: boolean().notNull().default(true),
})
export const fieldsOfStudy = pgTable('fields_of_study', {
  id: smallserial().primaryKey(),
  code: varchar({ length: 50 }).notNull().unique(),
  name: varchar({ length: 150 }).notNull(),
  parent_id: smallint().references(() => fieldsOfStudy.id),
  is_active: boolean().notNull().default(true),
})
// A field can belong to several degree levels without duplicating the lookup row.
export const degreeFields = pgTable(
  'degree_fields',
  {
    degree_type_id: smallint()
      .notNull()
      .references(() => degreeTypes.id),
    field_of_study_id: smallint()
      .notNull()
      .references(() => fieldsOfStudy.id),
  },
  (t) => [primaryKey({ columns: [t.degree_type_id, t.field_of_study_id] })],
)
const profileId = () =>
  uuid()
    .primaryKey()
    .references(() => learnerProfiles.id, { onDelete: 'cascade' })
const institutionId = () => uuid().references(() => institutions.id)
export const schoolGroups = pgTable('school_groups', {
  id: smallserial().primaryKey(),
  code: varchar({ length: 50 }).notNull().unique(),
  name: varchar({ length: 160 }).notNull(),
  is_active: boolean().notNull().default(true),
})
export const schoolDetails = pgTable(
  'school_learner_details',
  {
    learner_profile_id: profileId(),
    education_board_id: smallint()
      .notNull()
      .references(() => educationBoards.id),
    school_class_id: smallint()
      .notNull()
      .references(() => schoolClasses.id),
    school_group_id: smallint().references(() => schoolGroups.id),
    institution_id: institutionId(),
    academic_start_year: smallint(),
    academic_end_year: smallint(),
    ...timestamps(),
  },
  (t) => [
    check(
      'school_year_order',
      sql`${t.academic_end_year} >= ${t.academic_start_year}`,
    ),
  ],
)
export const collegeDetails = pgTable(
  'college_learner_details',
  {
    learner_profile_id: profileId(),
    degree_type_id: smallint()
      .notNull()
      .references(() => degreeTypes.id),
    field_of_study_id: smallint()
      .notNull()
      .references(() => fieldsOfStudy.id),
    institution_id: institutionId(),
    current_year: smallint(),
    start_year: smallint(),
    expected_end_year: smallint(),
    ...timestamps(),
  },
  (t) => [
    check('college_year_order', sql`${t.expected_end_year} >= ${t.start_year}`),
    check('college_current_year', sql`${t.current_year} > 0`),
    foreignKey({
      columns: [t.degree_type_id, t.field_of_study_id],
      foreignColumns: [
        degreeFields.degree_type_id,
        degreeFields.field_of_study_id,
      ],
      name: 'college_degree_field_fk',
    }),
  ],
)
export const graduateDetails = pgTable(
  'graduate_learner_details',
  {
    learner_profile_id: profileId(),
    highest_degree_type_id: smallint()
      .notNull()
      .references(() => degreeTypes.id),
    field_of_study_id: smallint()
      .notNull()
      .references(() => fieldsOfStudy.id),
    institution_id: institutionId(),
    graduation_year: smallint(),
    ...timestamps(),
  },
  (t) => [
    foreignKey({
      columns: [t.highest_degree_type_id, t.field_of_study_id],
      foreignColumns: [
        degreeFields.degree_type_id,
        degreeFields.field_of_study_id,
      ],
      name: 'graduate_degree_field_fk',
    }),
  ],
)
export const industries = lookup('industries')
export const jobRoles = pgTable('job_roles', {
  id: smallserial().primaryKey(),
  industry_id: smallint().references(() => industries.id),
  name: varchar({ length: 120 }).notNull(),
  is_active: boolean().notNull().default(true),
})
export const experienceRanges = pgTable('experience_ranges', {
  id: smallserial().primaryKey(),
  code: varchar({ length: 30 }).notNull().unique(),
  label: varchar({ length: 50 }).notNull(),
  min_years: smallint().notNull(),
  max_years: smallint(),
})
export const professionalDetails = pgTable('professional_learner_details', {
  learner_profile_id: profileId(),
  industry_id: smallint().references(() => industries.id),
  job_role_id: smallint().references(() => jobRoles.id),
  experience_range_id: smallint().references(() => experienceRanges.id),
  organization_name: varchar({ length: 200 }),
  job_title: varchar({ length: 150 }),
  ...timestamps(),
})
export const independentDetails = pgTable('independent_learner_details', {
  learner_profile_id: profileId(),
  learning_purpose: varchar({ length: 300 }),
  ...timestamps(),
})
export const learningGoals = lookup('learning_goals')
export const subjects = pgTable('subjects', {
  id: smallserial().primaryKey(),
  code: varchar({ length: 60 }).notNull().unique(),
  name: varchar({ length: 120 }).notNull(),
  parent_id: smallint().references(() => subjects.id),
  is_active: boolean().notNull().default(true),
})
export const schoolGroupSubjects = pgTable(
  'school_group_subjects',
  {
    school_group_id: smallint()
      .notNull()
      .references(() => schoolGroups.id),
    subject_id: smallint()
      .notNull()
      .references(() => subjects.id),
    is_included: boolean().notNull().default(false),
  },
  (t) => [primaryKey({ columns: [t.school_group_id, t.subject_id] })],
)
export const learnerGoals = pgTable(
  'learner_goals',
  {
    learner_profile_id: uuid()
      .notNull()
      .references(() => learnerProfiles.id, { onDelete: 'cascade' }),
    learning_goal_id: smallint()
      .notNull()
      .references(() => learningGoals.id),
    created_at: timestamp({ withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [primaryKey({ columns: [t.learner_profile_id, t.learning_goal_id] })],
)
export const learnerSubjects = pgTable(
  'learner_subjects',
  {
    learner_profile_id: uuid()
      .notNull()
      .references(() => learnerProfiles.id, { onDelete: 'cascade' }),
    subject_id: smallint()
      .notNull()
      .references(() => subjects.id),
    interest_level: smallint(),
  },
  (t) => [
    primaryKey({ columns: [t.learner_profile_id, t.subject_id] }),
    check('interest_range', sql`${t.interest_level} BETWEEN 1 AND 5`),
  ],
)
export const sessions = pgTable(
  'sessions',
  {
    token_hash: varchar({ length: 64 }).primaryKey(),
    user_id: uuid()
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    expires_at: timestamp({ withTimezone: true }).notNull(),
    created_at: timestamp({ withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index('session_expiry_idx').on(t.expires_at),
    index('session_user_idx').on(t.user_id),
  ],
)
