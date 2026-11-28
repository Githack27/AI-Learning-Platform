import { and, eq, gt, lt, or, sql } from 'drizzle-orm'
import * as t from './db/schema.js'
import { registrationSchema, loginSchema, parse, fail } from './validation.js'
import {
  hashPassword,
  verifyPassword,
  newToken,
  tokenHash,
  sessionCookie,
  cookieOptions,
} from './security.js'

const publicUser = {
  id: t.users.id,
  first_name: t.users.first_name,
  last_name: t.users.last_name,
  username: t.users.username,
  email: t.users.email,
  phone_number: t.users.phone_number,
  is_email_verified: t.users.is_email_verified,
  is_phone_verified: t.users.is_phone_verified,
  created_at: t.users.created_at,
}
const detailTables = {
  SCHOOL: t.schoolDetails,
  COLLEGE: t.collegeDetails,
  GRADUATE: t.graduateDetails,
  PROFESSIONAL: t.professionalDetails,
  INDEPENDENT: t.independentDetails,
}

async function requireLookup(db, table, id, field) {
  if (id == null) return
  const conditions = [eq(table.id, id)]
  if (table.is_active) conditions.push(eq(table.is_active, true))
  const [row] = await db
    .select()
    .from(table)
    .where(and(...conditions))
    .limit(1)
  if (!row) fail('Choose an available option.', 400, field)
  return row
}
async function validateReferences(db, data) {
  const { details: d, learner_type_code: type } = data.profile
  const p = 'profile.details.'
  if (type === 'SCHOOL') {
    await requireLookup(
      db,
      t.educationBoards,
      d.education_board_id,
      p + 'education_board_id',
    )
    await requireLookup(
      db,
      t.schoolClasses,
      d.school_class_id,
      p + 'school_class_id',
    )
  }
  if (type === 'COLLEGE' || type === 'GRADUATE') {
    const key = type === 'COLLEGE' ? 'degree_type_id' : 'highest_degree_type_id'
    await requireLookup(db, t.degreeTypes, d[key], p + key)
    await requireLookup(
      db,
      t.fieldsOfStudy,
      d.field_of_study_id,
      p + 'field_of_study_id',
    )
    const [match] = await db
      .select()
      .from(t.degreeFields)
      .where(
        and(
          eq(t.degreeFields.degree_type_id, d[key]),
          eq(t.degreeFields.field_of_study_id, d.field_of_study_id),
        ),
      )
      .limit(1)
    if (!match)
      fail(
        'This course does not belong to the selected degree level.',
        400,
        p + 'field_of_study_id',
      )
  }
  if (d.institution_id) {
    const institution = await requireLookup(
      db,
      t.institutions,
      d.institution_id,
      p + 'institution_id',
    )
    if (
      institution.country_code !== 'IN' ||
      institution.institution_type !==
        (type === 'SCHOOL' ? 'SCHOOL' : 'COLLEGE')
    )
      fail('Choose a matching Indian institution.', 400, p + 'institution_id')
  }
  if (type === 'PROFESSIONAL') {
    await requireLookup(db, t.industries, d.industry_id, p + 'industry_id')
    await requireLookup(
      db,
      t.experienceRanges,
      d.experience_range_id,
      p + 'experience_range_id',
    )
    if (d.job_role_id) {
      const role = await requireLookup(
        db,
        t.jobRoles,
        d.job_role_id,
        p + 'job_role_id',
      )
      if (!d.industry_id || role.industry_id !== d.industry_id)
        fail(
          'Choose a role within your selected industry.',
          400,
          p + 'job_role_id',
        )
    }
  }
  const pref = data.preferences
  await requireLookup(
    db,
    t.languages,
    pref.preferred_language_id,
    'preferences.preferred_language_id',
  )
  for (const id of pref.goal_ids)
    await requireLookup(db, t.learningGoals, id, 'preferences.goal_ids')
  for (const subject of pref.subjects)
    await requireLookup(
      db,
      t.subjects,
      subject.subject_id,
      'preferences.subjects',
    )
}
async function createSession(db, userId, days) {
  const token = newToken()
  const expires = new Date(Date.now() + days * 86400000)
  await db.delete(t.sessions).where(lt(t.sessions.expires_at, new Date()))
  await db.insert(t.sessions).values({
    token_hash: tokenHash(token),
    user_id: userId,
    expires_at: expires,
  })
  return { token, expires, days }
}
function sendSession(reply, session, production, persistent = true) {
  reply.setCookie(sessionCookie, session.token, {
    ...cookieOptions(production),
    ...(persistent
      ? { maxAge: session.days * 86400, expires: session.expires }
      : {}),
  })
}
export async function authenticatedUser(db, request) {
  const token = request.cookies[sessionCookie]
  if (!token || !/^[A-Za-z0-9_-]{43}$/.test(token))
    fail('Please sign in to continue.', 401)
  const [user] = await db
    .select(publicUser)
    .from(t.sessions)
    .innerJoin(t.users, eq(t.users.id, t.sessions.user_id))
    .where(
      and(
        eq(t.sessions.token_hash, tokenHash(token)),
        gt(t.sessions.expires_at, new Date()),
        eq(t.users.is_active, true),
      ),
    )
    .limit(1)
  if (!user) fail('Your session has expired. Please sign in again.', 401)
  return user
}
export function registerAuthRoutes(
  app,
  db,
  { production = false, authLimit = 12 } = {},
) {
  const limited = {
    config: { rateLimit: { max: authLimit, timeWindow: '1 minute' } },
  }
  app.post('/api/auth/register', limited, async (request, reply) => {
    const data = parse(registrationSchema, request.body)
    // Hash outside the transaction so hashing never occupies a database connection.
    const password_hash = await hashPassword(data.account.password)
    const result = await db.transaction(async (tx) => {
      await validateReferences(tx, data)
      const [type] = await tx
        .select()
        .from(t.learnerTypes)
        .where(
          and(
            eq(t.learnerTypes.code, data.profile.learner_type_code),
            eq(t.learnerTypes.is_active, true),
          ),
        )
        .limit(1)
      if (!type)
        fail(
          'Choose an available learner category.',
          400,
          'profile.learner_type_code',
        )
      const { password: _password, ...account } = data.account
      const [user] = await tx
        .insert(t.users)
        .values({
          ...account,
          last_name: account.last_name || null,
          phone_number: account.phone_number
            ? `+91${account.phone_number.replace(/^\+91/, '')}`
            : null,
          password_hash,
        })
        .returning(publicUser)
      const [profile] = await tx
        .insert(t.learnerProfiles)
        .values({
          user_id: user.id,
          learner_type_id: type.id,
          profile_completed: true,
          onboarding_completed: true,
        })
        .returning()
      const { institution_name, ...details } = data.profile.details
      if (institution_name && !details.institution_id) {
        const institutionType = type.code === 'SCHOOL' ? 'SCHOOL' : 'COLLEGE'
        const [existing] = await tx
          .select({ id: t.institutions.id })
          .from(t.institutions)
          .where(
            and(
              sql`lower(${t.institutions.name}) = lower(${institution_name})`,
              eq(t.institutions.institution_type, institutionType),
              eq(t.institutions.country_code, 'IN'),
            ),
          )
          .limit(1)
        const institution =
          existing ||
          (
            await tx
              .insert(t.institutions)
              .values({
                name: institution_name,
                institution_type: institutionType,
              })
              .returning({ id: t.institutions.id })
          )[0]
        details.institution_id = institution.id
      }
      await tx
        .insert(detailTables[type.code])
        .values({ ...details, learner_profile_id: profile.id })
      const { goal_ids, subjects, ...preferences } = data.preferences
      await tx
        .insert(t.userPreferences)
        .values({ ...preferences, learner_profile_id: profile.id })
      if (goal_ids.length)
        await tx.insert(t.learnerGoals).values(
          goal_ids.map((learning_goal_id) => ({
            learner_profile_id: profile.id,
            learning_goal_id,
          })),
        )
      if (subjects.length)
        await tx.insert(t.learnerSubjects).values(
          subjects.map((subject) => ({
            ...subject,
            learner_profile_id: profile.id,
          })),
        )
      const session = await createSession(tx, user.id, 7)
      return { user, session }
    })
    sendSession(reply, result.session, production)
    return reply.code(201).send({ user: result.user })
  })
  app.post('/api/auth/login', limited, async (request, reply) => {
    const data = parse(loginSchema, request.body)
    const identifier = data.identifier.toLowerCase()
    const [account] = await db
      .select()
      .from(t.users)
      .where(
        or(eq(t.users.email, identifier), eq(t.users.username, identifier)),
      )
      .limit(1)
    const valid = await verifyPassword(account?.password_hash, data.password)
    if (!account || !valid || !account.is_active)
      fail('The email or username and password do not match.', 401)
    const session = await db.transaction(async (tx) => {
      // Revoke the current browser session when signing in again.
      if (request.cookies[sessionCookie])
        await tx
          .delete(t.sessions)
          .where(
            eq(
              t.sessions.token_hash,
              tokenHash(request.cookies[sessionCookie]),
            ),
          )
      return createSession(tx, account.id, data.remember ? 30 : 1)
    })
    sendSession(reply, session, production, data.remember)
    return { message: 'Signed in successfully.' }
  })
  app.get('/api/auth/me', async (request) => {
    const user = await authenticatedUser(db, request)
    const [profile] = await db
      .select({
        id: t.learnerProfiles.id,
        learner_type_code: t.learnerTypes.code,
        learner_type_name: t.learnerTypes.name,
        profile_completed: t.learnerProfiles.profile_completed,
        onboarding_completed: t.learnerProfiles.onboarding_completed,
      })
      .from(t.learnerProfiles)
      .innerJoin(
        t.learnerTypes,
        eq(t.learnerTypes.id, t.learnerProfiles.learner_type_id),
      )
      .where(eq(t.learnerProfiles.user_id, user.id))
      .limit(1)
    if (!profile) fail('Your learner profile could not be found.', 409)
    const [preferences] = await db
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
      .limit(1)
    const goals = await db
      .select({ id: t.learningGoals.id, name: t.learningGoals.name })
      .from(t.learnerGoals)
      .innerJoin(
        t.learningGoals,
        eq(t.learningGoals.id, t.learnerGoals.learning_goal_id),
      )
      .where(eq(t.learnerGoals.learner_profile_id, profile.id))
    const subjects = await db
      .select({
        id: t.subjects.id,
        name: t.subjects.name,
        interest_level: t.learnerSubjects.interest_level,
      })
      .from(t.learnerSubjects)
      .innerJoin(t.subjects, eq(t.subjects.id, t.learnerSubjects.subject_id))
      .where(eq(t.learnerSubjects.learner_profile_id, profile.id))
    return { user, profile, preferences, goals, subjects }
  })
  app.post('/api/auth/logout', async (request, reply) => {
    if (request.cookies[sessionCookie])
      await db
        .delete(t.sessions)
        .where(
          eq(t.sessions.token_hash, tokenHash(request.cookies[sessionCookie])),
        )
    reply.clearCookie(sessionCookie, cookieOptions(production))
    return { message: 'Signed out successfully.' }
  })
}
