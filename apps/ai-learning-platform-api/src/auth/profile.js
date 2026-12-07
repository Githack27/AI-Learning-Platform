import { teachingDetails } from '../teachers/profile.js'
import { eq, sql } from 'drizzle-orm'
import * as t from '../db/schema.js'
import { fail } from '../http/validation.js'

// One allowlist for the session response and the assistant's account reader.
export const publicUser = {
  id: t.users.id,
  role_code: t.users.role_code,
  first_name: t.users.first_name,
  last_name: t.users.last_name,
  username: t.users.username,
  email: t.users.email,
  phone_number: t.users.phone_number,
  is_email_verified: t.users.is_email_verified,
  is_phone_verified: t.users.is_phone_verified,
  created_at: t.users.created_at,
}

async function learnerDetails(db, profile) {
  const institution = {
    institution: t.institutions.name,
    city: t.institutions.city,
    state: t.institutions.state,
  }
  let query
  switch (profile.learner_type_code) {
    case 'SCHOOL':
      query = db
        .select({
          board: t.educationBoards.name,
          board_code: t.educationBoards.code,
          class: t.schoolClasses.name,
          class_code: t.schoolClasses.code,
          school_class_id: t.schoolDetails.school_class_id,
          school_group_id: t.schoolDetails.school_group_id,
          group: t.schoolGroups.name,
          group_code: t.schoolGroups.code,
          academic_start_year: t.schoolDetails.academic_start_year,
          academic_end_year: t.schoolDetails.academic_end_year,
          ...institution,
        })
        .from(t.schoolDetails)
        .innerJoin(
          t.educationBoards,
          eq(t.educationBoards.id, t.schoolDetails.education_board_id),
        )
        .innerJoin(
          t.schoolClasses,
          eq(t.schoolClasses.id, t.schoolDetails.school_class_id),
        )
        .leftJoin(
          t.schoolGroups,
          eq(t.schoolGroups.id, t.schoolDetails.school_group_id),
        )
        .leftJoin(
          t.institutions,
          eq(t.institutions.id, t.schoolDetails.institution_id),
        )
        .where(eq(t.schoolDetails.learner_profile_id, profile.id))
      break
    case 'COLLEGE':
      query = db
        .select({
          degree: t.degreeTypes.name,
          field_of_study: t.fieldsOfStudy.name,
          current_year: t.collegeDetails.current_year,
          start_year: t.collegeDetails.start_year,
          expected_end_year: t.collegeDetails.expected_end_year,
          ...institution,
        })
        .from(t.collegeDetails)
        .innerJoin(
          t.degreeTypes,
          eq(t.degreeTypes.id, t.collegeDetails.degree_type_id),
        )
        .innerJoin(
          t.fieldsOfStudy,
          eq(t.fieldsOfStudy.id, t.collegeDetails.field_of_study_id),
        )
        .leftJoin(
          t.institutions,
          eq(t.institutions.id, t.collegeDetails.institution_id),
        )
        .where(eq(t.collegeDetails.learner_profile_id, profile.id))
      break
    case 'GRADUATE':
      query = db
        .select({
          highest_degree: t.degreeTypes.name,
          field_of_study: t.fieldsOfStudy.name,
          graduation_year: t.graduateDetails.graduation_year,
          ...institution,
        })
        .from(t.graduateDetails)
        .innerJoin(
          t.degreeTypes,
          eq(t.degreeTypes.id, t.graduateDetails.highest_degree_type_id),
        )
        .innerJoin(
          t.fieldsOfStudy,
          eq(t.fieldsOfStudy.id, t.graduateDetails.field_of_study_id),
        )
        .leftJoin(
          t.institutions,
          eq(t.institutions.id, t.graduateDetails.institution_id),
        )
        .where(eq(t.graduateDetails.learner_profile_id, profile.id))
      break
    case 'PROFESSIONAL':
      query = db
        .select({
          industry: t.industries.name,
          job_role: t.jobRoles.name,
          experience: t.experienceRanges.label,
          organization_name: t.professionalDetails.organization_name,
          job_title: t.professionalDetails.job_title,
        })
        .from(t.professionalDetails)
        .leftJoin(
          t.industries,
          eq(t.industries.id, t.professionalDetails.industry_id),
        )
        .leftJoin(
          t.jobRoles,
          eq(t.jobRoles.id, t.professionalDetails.job_role_id),
        )
        .leftJoin(
          t.experienceRanges,
          eq(t.experienceRanges.id, t.professionalDetails.experience_range_id),
        )
        .where(eq(t.professionalDetails.learner_profile_id, profile.id))
      break
    case 'INDEPENDENT':
      query = db
        .select({ learning_purpose: t.independentDetails.learning_purpose })
        .from(t.independentDetails)
        .where(eq(t.independentDetails.learner_profile_id, profile.id))
      break
    default:
      return null
  }
  const details = (await query.limit(1))[0] || null
  if (details?.school_group_id) {
    // The profile reader exposes the core included subjects, not user interests.
    details.group_subjects = await db
      .select({ code: t.subjects.code, name: t.subjects.name })
      .from(t.schoolGroupSubjects)
      .innerJoin(
        t.subjects,
        eq(t.subjects.id, t.schoolGroupSubjects.subject_id),
      )
      .where(
        sql`${t.schoolGroupSubjects.school_group_id} = ${details.school_group_id} AND ${t.schoolGroupSubjects.is_included}`,
      )
  }
  return details
}

export async function readProfile(db, user) {
  const isTeacher = user.role_code === 'TEACHER'
  const [profile] = await db
    .select({
      id: t.learnerProfiles.id,
      learner_type_code: t.learnerTypes.code,
      learner_type_name: t.learnerTypes.name,
      profile_completed: t.learnerProfiles.profile_completed,
      onboarding_completed: t.learnerProfiles.onboarding_completed,
    })
    .from(t.learnerProfiles)
    .leftJoin(
      t.learnerTypes,
      eq(t.learnerTypes.id, t.learnerProfiles.learner_type_id),
    )
    .where(eq(t.learnerProfiles.user_id, user.id))
    .limit(1)
  if (!profile || (!isTeacher && !profile.learner_type_code))
    fail(
      isTeacher
        ? 'Your teaching profile could not be found.'
        : 'Your learner profile could not be found.',
      409,
    )
  const [preferences, goals, subjects, details] = await Promise.all([
    db
      .select({
        preferred_language_id: t.userPreferences.preferred_language_id,
        language: t.languages.name,
        timezone: t.userPreferences.timezone,
        date_format: t.userPreferences.date_format,
      })
      .from(t.userPreferences)
      .leftJoin(
        t.languages,
        eq(t.languages.id, t.userPreferences.preferred_language_id),
      )
      .where(eq(t.userPreferences.learner_profile_id, profile.id))
      .limit(1),
    db
      .select({ id: t.learningGoals.id, name: t.learningGoals.name })
      .from(t.learnerGoals)
      .innerJoin(
        t.learningGoals,
        eq(t.learningGoals.id, t.learnerGoals.learning_goal_id),
      )
      .where(eq(t.learnerGoals.learner_profile_id, profile.id))
      .orderBy(t.learningGoals.id)
      .limit(100),
    isTeacher
      ? []
      : db
          .select({
            id: t.subjects.id,
            name: t.subjects.name,
            interest_level: t.learnerSubjects.interest_level,
          })
          .from(t.learnerSubjects)
          .innerJoin(t.subjects, eq(t.subjects.id, t.learnerSubjects.subject_id))
          .where(eq(t.learnerSubjects.learner_profile_id, profile.id))
          .orderBy(t.subjects.id)
          .limit(100),
    isTeacher ? teachingDetails(db, profile.id) : learnerDetails(db, profile),
  ])
  return {
    user: Object.fromEntries(
      Object.keys(publicUser).map((key) => [key, user[key]]),
    ),
    profile: { ...profile, details },
    preferences: preferences[0] || null,
    goals,
    subjects,
  }
}
