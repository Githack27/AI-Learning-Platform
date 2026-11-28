import { eq } from 'drizzle-orm'
import * as t from './schema.js'
import { courseCatalog, industryCatalog } from './catalog.js'

export async function seedDatabase(db) {
  await db.transaction(async (tx) => {
    const seed = async (table, rows) => {
      const existing = await tx.select().from(table)
      const codes = new Set(existing.map((row) => row.code))
      const missing = rows.filter((row) => !codes.has(row.code))
      if (!missing.length) return existing
      const added = await tx
        .insert(table)
        .values(missing)
        .onConflictDoNothing()
        .returning()
      return [...existing, ...added]
    }
    await seed(
      t.learnerTypes,
      [
        ['SCHOOL', 'School student'],
        ['COLLEGE', 'College student'],
        ['GRADUATE', 'Graduate'],
        ['PROFESSIONAL', 'Working professional'],
        ['INDEPENDENT', 'Independent learner'],
      ].map(([code, name]) => ({ code, name })),
    )
    await seed(
      t.languages,
      [
        ['en', 'English'],
        ['ta', 'Tamil'],
        ['hi', 'Hindi'],
        ['te', 'Telugu'],
        ['ml', 'Malayalam'],
      ].map(([code, name]) => ({ code, name })),
    )
    await seed(t.educationBoards, [
      {
        code: 'CBSE',
        name: 'Central Board of Secondary Education',
        short_name: 'CBSE',
      },
      {
        code: 'CISCE',
        name: 'Council for the Indian School Certificate Examinations',
        short_name: 'CISCE',
      },
      {
        code: 'NIOS',
        name: 'National Institute of Open Schooling',
        short_name: 'NIOS',
      },
    ])
    await seed(
      t.schoolClasses,
      Array.from({ length: 13 }, (_, n) => ({
        code: n ? `CLASS_${n}` : 'PRE_SCHOOL',
        name: n ? `Class ${n}` : 'Pre School',
        sort_order: n + 1,
      })),
    )
    const degrees = await seed(
      t.degreeTypes,
      [
        ['DIPLOMA', 'Diploma', 'UNDERGRADUATE'],
        ['UG', 'Undergraduate degree', 'UNDERGRADUATE'],
        ['PG', 'Postgraduate degree', 'POSTGRADUATE'],
        ['PHD', 'Doctorate / PhD', 'DOCTORATE'],
        ['CERTIFICATION', 'Professional certification', 'CERTIFICATION'],
      ].map(([code, name, education_level]) => ({
        code,
        name,
        education_level,
      })),
    )
    const fields = await seed(
      t.fieldsOfStudy,
      courseCatalog.map(({ code, name }) => ({ code, name })),
    )
    const fieldIds = new Map(fields.map((field) => [field.code, field.id]))
    const degreeIds = new Map(degrees.map((degree) => [degree.code, degree.id]))
    await tx
      .insert(t.degreeFields)
      .values(
        courseCatalog.map((course) => ({
          degree_type_id: degreeIds.get(course.level),
          field_of_study_id: fieldIds.get(course.code),
        })),
      )
      .onConflictDoNothing()
    const industries = await seed(
      t.industries,
      Object.entries(industryCatalog).map(([code, [name]]) => ({ code, name })),
    )
    for (const industry of industries) {
      const roles = industryCatalog[industry.code]?.slice(1) || []
      const existing = await tx
        .select()
        .from(t.jobRoles)
        .where(eq(t.jobRoles.industry_id, industry.id))
      const missing = roles.filter(
        (name) => !existing.some((role) => role.name === name),
      )
      if (missing.length)
        await tx
          .insert(t.jobRoles)
          .values(missing.map((name) => ({ name, industry_id: industry.id })))
    }
    await seed(
      t.experienceRanges,
      [
        ['FRESHER', 'Fresher', 0, 0],
        ['ONE_TO_TWO', '1–2 years', 1, 2],
        ['THREE_TO_FIVE', '3–5 years', 3, 5],
        ['SIX_TO_TEN', '6–10 years', 6, 10],
        ['TEN_PLUS', '10+ years', 10, null],
      ].map(([code, label, min_years, max_years]) => ({
        code,
        label,
        min_years,
        max_years,
      })),
    )
    await seed(
      t.learningGoals,
      [
        ['ACADEMIC', 'Academic improvement'],
        ['EXAM_PREP', 'Exam preparation'],
        ['CAREER', 'Career development'],
        ['SKILL', 'Skill development'],
        ['CERTIFICATION', 'Certification'],
        ['PERSONAL', 'Personal interest'],
      ].map(([code, name]) => ({ code, name })),
    )
    await seed(
      t.subjects,
      [
        'Mathematics',
        'Physics',
        'Chemistry',
        'Biology',
        'Computer Science',
        'Artificial Intelligence',
        'Data Science',
        'Programming',
        'Engineering',
        'English',
        'Tamil',
        'Hindi',
        'Telugu',
        'Malayalam',
        'History',
        'Geography',
        'Economics',
        'Commerce',
        'Finance',
        'Business and Management',
        'Law',
        'Medicine and Health',
        'Agriculture',
        'Design and Creativity',
        'Social Sciences',
        'Communication Skills',
        'Competitive Exams',
        'Personal Development',
      ].map((name) => ({
        code: name.toUpperCase().replace(/[^A-Z0-9]+/g, '_'),
        name,
      })),
    )
  })
}
