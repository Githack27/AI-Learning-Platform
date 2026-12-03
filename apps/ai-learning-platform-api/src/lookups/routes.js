import { and, asc, eq, ilike } from 'drizzle-orm'
import { z } from 'zod'
import * as t from '../db/schema.js'
import { numericQuery, parse } from '../http/validation.js'

export function registerLookupRoutes(app, db) {
  let cached
  let expires = 0
  let pending
  async function loadOptions() {
    const active = (table, order = table.name) =>
      db
        .select()
        .from(table)
        .where(eq(table.is_active, true))
        .orderBy(asc(order))
    const keys = [
      'learner_types',
      'education_boards',
      'school_classes',
      'degree_types',
      'languages',
      'learning_goals',
      'subjects',
      'industries',
      'experience_ranges',
      'school_groups',
      'school_group_subjects',
    ]
    const rows = await Promise.all([
      active(t.learnerTypes, t.learnerTypes.id),
      active(t.educationBoards),
      active(t.schoolClasses, t.schoolClasses.sort_order),
      active(t.degreeTypes, t.degreeTypes.id),
      active(t.languages, t.languages.id),
      active(t.learningGoals, t.learningGoals.id),
      active(t.subjects),
      active(t.industries),
      db
        .select()
        .from(t.experienceRanges)
        .orderBy(asc(t.experienceRanges.min_years)),
      active(t.schoolGroups),
      db
        .select({
          groupId: t.schoolGroupSubjects.school_group_id,
          subjectId: t.subjects.id,
          name: t.subjects.name,
          included: t.schoolGroupSubjects.is_included,
        })
        .from(t.schoolGroupSubjects)
        .innerJoin(
          t.subjects,
          eq(t.subjects.id, t.schoolGroupSubjects.subject_id),
        ),
    ])
    cached = Object.fromEntries(keys.map((key, i) => [key, rows[i]]))
    expires = Date.now() + 60000
    return cached
  }
  app.get('/api/onboarding/options', async () => {
    if (cached && Date.now() < expires) return cached
    // Concurrent first visitors share a catalog load instead of flooding the pool.
    pending ||= loadOptions().finally(() => {
      pending = undefined
    })
    return pending
  })
  app.get('/api/onboarding/fields', async (request) => {
    const { degree_type_id } = parse(
      z.object({ degree_type_id: numericQuery }),
      request.query,
    )
    return db
      .select({
        id: t.fieldsOfStudy.id,
        code: t.fieldsOfStudy.code,
        name: t.fieldsOfStudy.name,
      })
      .from(t.degreeFields)
      .innerJoin(
        t.fieldsOfStudy,
        eq(t.fieldsOfStudy.id, t.degreeFields.field_of_study_id),
      )
      .innerJoin(
        t.degreeTypes,
        eq(t.degreeTypes.id, t.degreeFields.degree_type_id),
      )
      .where(
        and(
          eq(t.degreeFields.degree_type_id, degree_type_id),
          eq(t.fieldsOfStudy.is_active, true),
          eq(t.degreeTypes.is_active, true),
        ),
      )
      .orderBy(asc(t.fieldsOfStudy.name))
  })
  app.get('/api/onboarding/job-roles', async (request) => {
    const { industry_id } = parse(
      z.object({ industry_id: numericQuery }),
      request.query,
    )
    return db
      .select({ id: t.jobRoles.id, name: t.jobRoles.name })
      .from(t.jobRoles)
      .innerJoin(t.industries, eq(t.industries.id, t.jobRoles.industry_id))
      .where(
        and(
          eq(t.jobRoles.industry_id, industry_id),
          eq(t.jobRoles.is_active, true),
          eq(t.industries.is_active, true),
        ),
      )
      .orderBy(asc(t.jobRoles.name))
  })
  app.get('/api/onboarding/institutions', async (request) => {
    const { q, type } = parse(
      z.object({
        q: z.string().trim().min(2).max(100),
        type: z.enum(['SCHOOL', 'COLLEGE']),
      }),
      request.query,
    )
    const escaped = q.replace(/[\\%_]/g, '\\$&')
    return db
      .select({ id: t.institutions.id, name: t.institutions.name })
      .from(t.institutions)
      .where(
        and(
          eq(t.institutions.institution_type, type),
          eq(t.institutions.country_code, 'IN'),
          ilike(t.institutions.name, `%${escaped}%`),
        ),
      )
      .orderBy(asc(t.institutions.name))
      .limit(20)
  })
}
