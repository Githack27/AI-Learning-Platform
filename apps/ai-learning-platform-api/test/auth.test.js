import { before, after, test } from 'node:test'
import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { fileURLToPath } from 'node:url'
import { readFileSync } from 'node:fs'
import { eq, inArray, sql } from 'drizzle-orm'
import { migrate } from 'drizzle-orm/postgres-js/migrator'
import { connectDatabase } from '../src/db/client.js'
import { seedDatabase } from '../src/db/seed.js'
import { syncBoards } from '../src/db/boards.js'
import { indianBoards } from '../src/db/indian-boards.js'
import * as t from '../src/db/schema.js'
import { buildApp } from '../src/app.js'
import { tokenHash } from '../src/auth/security.js'
import Redis from 'ioredis'

const url = process.env.TEST_DATABASE_URL
if (!url || !new URL(url).pathname.endsWith('_test'))
  throw new Error(
    'Set TEST_DATABASE_URL to a dedicated database whose name ends in _test. See README.md.',
  )
const { db, client } = connectDatabase(url)
const app = buildApp({ db, authLimit: 1000 })
const headers = {
  'x-csrf-protection': '1',
  origin: process.env.APP_ORIGIN || 'http://localhost:5173',
}
const prefix = `test_${randomUUID().replaceAll('-', '').slice(0, 12)}`
let count = 0
let options
const ids = []
const institutionNames = []
const password = 'a memorable learning passphrase'
const post = (path, payload, extra = {}) =>
  app.inject({
    method: 'POST',
    url: `/api/auth/${path}`,
    payload,
    headers: { ...headers, ...extra },
  })
const cookies = (response) =>
  response.cookies.map((cookie) => `${cookie.name}=${cookie.value}`).join('; ')
const me = (cookie) => app.inject({ url: '/api/auth/me', headers: { cookie } })
function payload(type = 'INDEPENDENT') {
  const name = `${prefix}_${++count}`
  const ug = options.degree_types.find((d) => d.code === 'UG')
  const pg = options.degree_types.find((d) => d.code === 'PG')
  const profiles = {
    SCHOOL: {
      education_board_id: options.education_boards[0].id,
      school_class_id: options.school_classes[0].id,
    },
    COLLEGE: {
      degree_type_id: ug.id,
      field_of_study_id: options.ugFields[0].id,
      current_year: 2,
      start_year: 2024,
      expected_end_year: 2028,
    },
    GRADUATE: {
      highest_degree_type_id: pg.id,
      field_of_study_id: options.pgFields[0].id,
      graduation_year: 2025,
    },
    PROFESSIONAL: {
      industry_id: options.industries[0].id,
      job_role_id: options.roles[0].id,
      experience_range_id: options.experience_ranges[0].id,
      organization_name: 'Example Organization',
      job_title: 'Researcher',
    },
    INDEPENDENT: { learning_purpose: 'Explore mathematics and science.' },
  }
  return {
    account: {
      first_name: 'Ananya',
      last_name: 'Rao',
      username: name,
      email: `${name}@example.test`,
      password,
      phone_number: '9876543210',
    },
    profile: { learner_type_code: type, details: profiles[type] },
    preferences: {
      preferred_language_id: options.languages[0].id,
      timezone: 'Asia/Kolkata',
      date_format: 'DD/MM/YYYY',
      goal_ids: [options.learning_goals[0].id],
      subjects: [{ subject_id: options.subjects[0].id, interest_level: 4 }],
    },
  }
}
async function register(data = payload()) {
  const response = await post('register', data)
  assert.equal(response.statusCode, 201, response.body)
  assert.equal(response.json().user.role_code, 'STUDENT')
  ids.push(response.json().user.id)
  return response
}
before(async () => {
  await migrate(db, {
    migrationsFolder: fileURLToPath(new URL('../drizzle', import.meta.url)),
  })
  await seedDatabase(db)
  await app.ready()
  options = (await app.inject('/api/onboarding/options')).json()
  options.ugFields = (
    await app.inject(
      `/api/onboarding/fields?degree_type_id=${options.degree_types.find((d) => d.code === 'UG').id}`,
    )
  ).json()
  options.pgFields = (
    await app.inject(
      `/api/onboarding/fields?degree_type_id=${options.degree_types.find((d) => d.code === 'PG').id}`,
    )
  ).json()
  options.roles = (
    await app.inject(
      `/api/onboarding/job-roles?industry_id=${options.industries[0].id}`,
    )
  ).json()
})
after(async () => {
  if (ids.length) await db.delete(t.users).where(inArray(t.users.id, ids))
  if (institutionNames.length)
    await db
      .delete(t.institutions)
      .where(inArray(t.institutions.name, institutionNames))
  await app.close()
  await client.end()
})

test('teacher registration validates teaching details and uses the common sign-in', async () => {
  const data = payload()
  delete data.preferences.subjects
  const board = options.education_boards[0]
  const subject = options.subjects[0]
  data.profile = { details: { education_board_id: board.id } }
  const missing = await post('register/teacher', data)
  assert.equal(missing.statusCode, 400)
  assert.ok(missing.json().fields['profile.details.subject_id'])

  data.profile.details = { subject_id: subject.id }
  const missingBoard = await post('register/teacher', data)
  assert.equal(missingBoard.statusCode, 400)
  assert.ok(missingBoard.json().fields['profile.details.education_board_id'])

  data.profile.details.education_board_id = 32767
  const unavailableBoard = await post('register/teacher', data)
  assert.equal(unavailableBoard.statusCode, 400)
  assert.ok(unavailableBoard.json().fields['profile.details.education_board_id'])

  data.profile.details.education_board_id = board.id
  data.profile.details.institution_name = '  Example School  '
  const registration = await post('register/teacher', data)
  assert.equal(registration.statusCode, 201, registration.body)
  const user = registration.json().user
  ids.push(user.id)
  assert.equal(user.role_code, 'TEACHER')
  assert.equal((await me(cookies(registration))).statusCode, 200)

  const login = await post('login', { identifier: data.account.username, password })
  assert.equal(login.statusCode, 200, login.body)
  const cookie = cookies(login)
  const response = await me(cookie)
  assert.equal(response.statusCode, 200, response.body)
  const session = response.json()
  assert.equal(session.user.role_code, 'TEACHER')
  assert.equal(session.profile.learner_type_code, null)
  assert.deepEqual(session.profile.details, {
    board: board.name,
    board_code: board.code,
    subject: subject.name,
    institution: 'Example School',
  })
  assert.deepEqual(session.subjects, [])
  assert.deepEqual(session.goals, [
    { id: options.learning_goals[0].id, name: options.learning_goals[0].name },
  ])
  assert.equal((await app.inject({ url: '/api/syllabus/context', headers: { cookie } })).statusCode, 200)
  assert.equal((await app.inject({ url: '/api/assistant/conversations', headers: { cookie } })).statusCode, 200)

  const withoutInstitute = await post('register/teacher', {
    account: payload().account,
    profile: { details: { education_board_id: board.id, subject_id: subject.id } },
    preferences: { timezone: 'Asia/Kolkata' },
  })
  assert.equal(withoutInstitute.statusCode, 201, withoutInstitute.body)
  ids.push(withoutInstitute.json().user.id)
  const optionalDetails = await me(cookies(withoutInstitute))
  assert.equal(optionalDetails.statusCode, 200, optionalDetails.body)
  assert.equal(optionalDetails.json().profile.details.institution, null)
})

test('catalog is seeded idempotently and courses are filtered by every degree level', async () => {
  const before = await db
    .select({ count: sql`count(*)::int` })
    .from(t.fieldsOfStudy)
  const sequence = await db.execute(
    sql`SELECT last_value FROM fields_of_study_id_seq`,
  )
  await seedDatabase(db)
  assert.deepEqual(
    await db.select({ count: sql`count(*)::int` }).from(t.fieldsOfStudy),
    before,
  )
  assert.equal(
    (await db.execute(sql`SELECT last_value FROM fields_of_study_id_seq`))[0]
      .last_value,
    sequence[0].last_value,
  )
  assert.equal(options.learner_types.length, 5)
  assert.equal(options.languages.length, 5)
  for (const degree of options.degree_types) {
    const result = await app.inject(
      `/api/onboarding/fields?degree_type_id=${degree.id}`,
    )
    assert.equal(result.statusCode, 200)
    assert.ok(result.json().length > 1)
    assert.ok(
      result.json().every((field) => field.code.startsWith(`${degree.code}_`)),
    )
  }
})
for (const type of [
  'SCHOOL',
  'COLLEGE',
  'GRADUATE',
  'PROFESSIONAL',
  'INDEPENDENT',
]) {
  test(`registers ${type} with exactly one learner detail row and saved preferences`, async () => {
    const data = payload(type)
    if (['SCHOOL', 'COLLEGE', 'GRADUATE'].includes(type)) {
      data.profile.details.institution_name = `${prefix} institution ${count}`
      institutionNames.push(data.profile.details.institution_name)
    }
    const result = await register(data)
    const response = await me(cookies(result))
    assert.equal(response.statusCode, 200, response.body)
    const account = response.json()
    assert.equal(account.profile.learner_type_code, type)
    assert.equal(account.profile.profile_completed, true)
    assert.equal(account.profile.onboarding_completed, true)
    assert.equal(account.preferences.timezone, 'Asia/Kolkata')
    assert.equal(account.goals.length, 1)
    assert.equal(account.subjects[0].interest_level, 4)
    assert.equal(account.user.is_email_verified, false)
    assert.equal(account.user.is_phone_verified, false)
    assert.equal(account.user.phone_number, '+919876543210')
    assert.ok(!response.body.includes('password_hash'))
    const [stored] = await db
      .select()
      .from(t.users)
      .where(eq(t.users.id, account.user.id))
    assert.match(stored.password_hash, /^\$argon2id\$/)
    assert.notEqual(stored.password_hash, password)
    let detailCount = 0
    for (const table of [
      t.schoolDetails,
      t.collegeDetails,
      t.graduateDetails,
      t.professionalDetails,
      t.independentDetails,
    ]) {
      const rows = await db
        .select()
        .from(table)
        .where(eq(table.learner_profile_id, account.profile.id))
      detailCount += rows.length
    }
    assert.equal(detailCount, 1)
    assert.match(result.headers['set-cookie'], /HttpOnly/)
    assert.match(result.headers['set-cookie'], /SameSite=Lax/)
  })
}
test('optional preferences and category details can be omitted', async () => {
  const data = payload()
  data.account.last_name = ''
  data.account.phone_number = ''
  data.profile.details = {}
  data.preferences = { timezone: 'Asia/Kolkata' }
  const result = await register(data)
  const account = (await me(cookies(result))).json()
  assert.equal(account.user.last_name, null)
  assert.equal(account.user.phone_number, null)
  assert.equal(account.preferences.date_format, 'DD/MM/YYYY')
  assert.deepEqual(account.goals, [])
})
test('case-insensitive uniqueness rejects duplicate email and username', async () => {
  const data = payload()
  await register(data)
  const duplicateEmail = payload()
  duplicateEmail.account.email = data.account.email.toUpperCase()
  assert.equal((await post('register', duplicateEmail)).statusCode, 409)
  const duplicateUsername = payload()
  duplicateUsername.account.username = data.account.username.toUpperCase()
  assert.equal((await post('register', duplicateUsername)).statusCode, 409)
})
test('sign in accepts username and email without case sensitivity; bad credentials are generic', async () => {
  const data = payload()
  await register(data)
  for (const identifier of [
    data.account.username.toUpperCase(),
    data.account.email.toUpperCase(),
  ]) {
    const result = await post('login', {
      identifier,
      password,
      remember: true,
    })
    assert.equal(result.statusCode, 200, result.body)
    assert.match(result.headers['set-cookie'], /Max-Age=2592000/)
    assert.equal((await me(cookies(result))).statusCode, 200)
  }
  const wrong = await post('login', {
    identifier: data.account.email,
    password: 'incorrect password',
  })
  const unknown = await post('login', {
    identifier: 'unknown@example.test',
    password: 'incorrect password',
  })
  assert.equal(wrong.statusCode, 401)
  assert.equal(unknown.statusCode, 401)
  assert.deepEqual(wrong.json(), unknown.json())
})
test('logout revokes the server session and expired sessions fail', async () => {
  const result = await register()
  const cookie = cookies(result)
  assert.equal((await post('logout', {}, { cookie })).statusCode, 200)
  assert.equal((await me(cookie)).statusCode, 401)
  const second = await register()
  const hash = tokenHash(second.cookies[0].value)
  await db
    .update(t.sessions)
    .set({ expires_at: new Date(0) })
    .where(eq(t.sessions.token_hash, hash))
  assert.equal((await me(cookies(second))).statusCode, 401)
})
test('inactive accounts cannot sign in or use existing sessions', async () => {
  const data = payload()
  const result = await register(data)
  await db
    .update(t.users)
    .set({ is_active: false })
    .where(eq(t.users.id, result.json().user.id))
  assert.equal(
    (await post('login', { identifier: data.account.email, password }))
      .statusCode,
    401,
  )
  assert.equal((await me(cookies(result))).statusCode, 401)
})
test('degree and course mismatch is rejected for college students and graduates', async () => {
  for (const type of ['COLLEGE', 'GRADUATE']) {
    const data = payload(type)
    data.profile.details.field_of_study_id =
      type === 'COLLEGE' ? options.pgFields[0].id : options.ugFields[0].id
    const result = await post('register', data)
    assert.equal(result.statusCode, 400)
    assert.ok(result.json().fields['profile.details.field_of_study_id'])
  }
})
test('rejects invalid references, year ordering, duplicate goals, bad interests and server-owned fields', async () => {
  const invalid = [
    (d) => {
      d.account.password = 'short'
    },
    (d) => {
      d.account.is_email_verified = true
    },
    (d) => {
      d.preferences.timezone = 'Europe/London'
    },
    (d) => {
      d.preferences.goal_ids = [32767]
    },
    (d) => {
      d.preferences.goal_ids.push(d.preferences.goal_ids[0])
    },
    (d) => {
      d.preferences.subjects[0].interest_level = 6
    },
    (d) => {
      d.profile = {
        learner_type_code: 'SCHOOL',
        details: { education_board_id: 32767, school_class_id: 1 },
      }
    },
    (d) => {
      d.profile = payload('COLLEGE').profile
      d.profile.details.start_year = 2030
      d.profile.details.expected_end_year = 2020
    },
    (d) => {
      d.profile = payload('GRADUATE').profile
      d.profile.details.graduation_year = new Date().getFullYear() + 1
    },
  ]
  for (const change of invalid) {
    const data = payload()
    change(data)
    const response = await post('register', data)
    assert.equal(response.statusCode, 400, response.body)
    assert.equal(
      (
        await db
          .select()
          .from(t.users)
          .where(eq(t.users.email, data.account.email))
      ).length,
      0,
    )
  }
})
test('professional job roles must belong to the chosen industry', async () => {
  const data = payload('PROFESSIONAL')
  data.profile.details.industry_id = options.industries[1].id
  assert.equal((await post('register', data)).statusCode, 400)
})
test('transaction rolls back an account and institution when a later database write fails', async () => {
  const data = payload('SCHOOL')
  data.profile.details.institution_name = `${prefix} rollback institution`
  data.preferences.date_format = 'YYYY-MM-DD'
  await db.execute(
    sql`ALTER TABLE user_preferences ADD CONSTRAINT test_reject_date CHECK (date_format <> 'YYYY-MM-DD')`,
  )
  try {
    const response = await post('register', data)
    assert.equal(response.statusCode, 500)
    assert.equal(
      (
        await db
          .select()
          .from(t.users)
          .where(eq(t.users.email, data.account.email))
      ).length,
      0,
    )
    assert.equal(
      (
        await db
          .select()
          .from(t.institutions)
          .where(eq(t.institutions.name, data.profile.details.institution_name))
      ).length,
      0,
    )
    assert.ok(!response.body.includes('INSERT'))
  } finally {
    await db.execute(
      sql`ALTER TABLE user_preferences DROP CONSTRAINT test_reject_date`,
    )
  }
})
test('unsafe requests require the anti-CSRF header and a permitted origin', async () => {
  assert.equal(
    (await app.inject({ method: 'POST', url: '/api/auth/logout', payload: {} }))
      .statusCode,
    403,
  )
  assert.equal(
    (await post('logout', {}, { origin: 'https://untrusted.example' }))
      .statusCode,
    403,
  )
  assert.equal(
    (await post('logout', {}, { 'sec-fetch-site': 'cross-site' })).statusCode,
    403,
  )
})
test('production cookies are secure and sign-in attempts are rate limited', async () => {
  const limited = buildApp({
    db,
    production: true,
    secureCookies: true,
    authLimit: 2,
  })
  try {
    const data = payload()
    const registered = await limited.inject({
      method: 'POST',
      url: '/api/auth/register',
      headers,
      payload: data,
    })
    assert.equal(registered.statusCode, 201, registered.body)
    ids.push(registered.json().user.id)
    assert.match(registered.headers['set-cookie'], /Secure/)
    for (let n = 0; n < 2; n++)
      await limited.inject({
        method: 'POST',
        url: '/api/auth/login',
        headers,
        payload: { identifier: 'missing', password },
      })
    const blocked = await limited.inject({
      method: 'POST',
      url: '/api/auth/login',
      headers,
      payload: { identifier: 'missing', password },
    })
    assert.equal(blocked.statusCode, 429)
  } finally {
    await limited.close()
  }
})
test(
  'shared Redis enforces one rate limit across two API instances',
  { skip: !process.env.REDIS_URL },
  async () => {
    const redis = new Redis(process.env.REDIS_URL, {
      lazyConnect: true,
      connectTimeout: 3000,
      maxRetriesPerRequest: 1,
    })
    const namespace = `alp:test:${randomUUID()}:`
    const first = buildApp({
      db,
      rateLimitRedis: redis,
      rateLimitNamespace: namespace,
      authLimit: 2,
    })
    const second = buildApp({
      db,
      rateLimitRedis: redis,
      rateLimitNamespace: namespace,
      authLimit: 2,
    })
    const request = {
      method: 'POST',
      url: '/api/auth/login',
      headers,
      payload: { identifier: `missing_${prefix}`, password },
    }
    try {
      await redis.connect()
      assert.equal((await first.inject(request)).statusCode, 401)
      assert.equal((await second.inject(request)).statusCode, 401)
      assert.equal((await first.inject(request)).statusCode, 429)
    } finally {
      await first.close()
      await second.close()
      redis.disconnect()
    }
  },
)

test('board SQL migration and reseeds retire polluted imports, preserve profile references and remain idempotent', async () => {
  const [cbse] = await db
    .select()
    .from(t.educationBoards)
    .where(eq(t.educationBoards.code, 'CBSE'))
  const [imported] = await db
    .insert(t.educationBoards)
    .values({
      code: `Q${Date.now()}`,
      name: `${prefix} Barbados-India relations`,
    })
    .returning()
  let userId
  try {
    const data = payload('SCHOOL')
    data.profile.details.education_board_id = imported.id
    const result = await register(data)
    userId = result.json().user.id
    const sequence = (
      await db.execute(sql`SELECT last_value FROM education_boards_id_seq`)
    )[0].last_value
    const migration = readFileSync(
      new URL('../drizzle/0002_indian_education_boards.sql', import.meta.url),
      'utf8',
    )
    await db.transaction(async (tx) => {
      for (const statement of migration.split('--> statement-breakpoint'))
        await tx.execute(sql.raw(statement))
    })
    assert.equal(await syncBoards(db), indianBoards.length)
    await seedDatabase(db)
    const active = await db
      .select()
      .from(t.educationBoards)
      .where(eq(t.educationBoards.is_active, true))
    assert.deepEqual(
      active.map((board) => board.code).sort(),
      indianBoards.map((board) => board.code).sort(),
    )
    assert.equal(active.find((board) => board.code === 'CBSE').id, cbse.id)
    assert.equal(
      (
        await db
          .select()
          .from(t.educationBoards)
          .where(eq(t.educationBoards.id, imported.id))
      )[0].is_active,
      false,
    )
    const savedProfile = await me(cookies(result))
    assert.equal(savedProfile.statusCode, 200)
    assert.equal(
      (
        await db
          .select()
          .from(t.schoolDetails)
          .where(eq(t.schoolDetails.education_board_id, imported.id))
      ).length,
      1,
    )
    assert.equal(
      (await db.execute(sql`SELECT last_value FROM education_boards_id_seq`))[0]
        .last_value,
      sequence,
    )
    const freshApp = buildApp({ db, authLimit: 1000 })
    try {
      const publicOptions = (
        await freshApp.inject('/api/onboarding/options')
      ).json()
      assert.equal(publicOptions.education_boards.length, indianBoards.length)
      assert.ok(
        !publicOptions.education_boards.some(
          (board) => board.id === imported.id,
        ),
      )
    } finally {
      await freshApp.close()
    }
    const rejected = payload('SCHOOL')
    rejected.profile.details.education_board_id = imported.id
    assert.equal((await post('register', rejected)).statusCode, 400)
  } finally {
    if (userId) await db.delete(t.users).where(eq(t.users.id, userId))
    await db
      .delete(t.educationBoards)
      .where(eq(t.educationBoards.id, imported.id))
  }
})
