import { before, after, test } from 'node:test'
import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { fileURLToPath } from 'node:url'
import { migrate } from 'drizzle-orm/postgres-js/migrator'
import { inArray, sql } from 'drizzle-orm'
import { buildApp } from '../src/app.js'
import { connectDatabase } from '../src/db/client.js'
import { seedDatabase } from '../src/db/seed.js'
import { users, institutions } from '../src/db/schema.js'

const url = process.env.TEST_DATABASE_URL
assert.ok(url && new URL(url).pathname.endsWith('_test'))
const { db, client } = connectDatabase(url)
const prefix = 'school_' + randomUUID().slice(0, 8)
const school = prefix + ' Academy'
const alternate = prefix + ' Other'
const ids = []
const calls = []
let attachmentId
let output
const json = (value) =>
  new Response(JSON.stringify(value), {
    headers: { 'content-type': 'application/json' },
  })
const fetcher = async (url, options) => {
  if (url.endsWith('/models')) return json({ data: [{ id: 'gpt-example' }] })
  if (url.endsWith('/model/info')) return json({ data: [] })
  if (url.endsWith('/utils/token_counter')) return json({ total_tokens: 800 })
  if (url.endsWith('/chat/completions')) {
    calls.push(JSON.parse(options.body))
    return json({
      choices: [{ finish_reason: 'stop', message: { content: output } }],
      model: 'gpt-example',
    })
  }
  throw Error('Unexpected AI request')
}
const app = buildApp({ db, authLimit: 1000, assistantFetcher: fetcher })
const headers = {
  'x-csrf-protection': '1',
  origin: process.env.APP_ORIGIN || 'http://localhost:5173',
}
let options, first, second, teacher, peer, outsider, student, otherGrade
let oldKey
async function request(user, method, path, body, status = 200) {
  const result = await app.inject({
    method,
    url: '/api' + path,
    headers: { ...headers, cookie: user?.cookie || '' },
    payload: body,
  })
  assert.equal(result.statusCode, status, result.body)
  return result.json()
}
async function register(label, role, name, standard = first) {
  const teacher = role === 'TEACHER'
  const details = {
    education_board_id: options.education_boards[0].id,
    institution_name: name,
  }
  const username = prefix + '_' + label
  const profile = teacher
    ? { details: { ...details, subject_id: options.subjects[0].id } }
    : {
        learner_type_code: 'SCHOOL',
        details: { ...details, school_class_id: standard,
          ...(options.school_classes.some(c => c.id === standard && ['CLASS_11','CLASS_12'].includes(c.code))
            ? { school_group_id: options.school_groups[0].id } : {}),
        },
      }
  const result = await app.inject({
    method: 'POST',
    url: '/api/auth/register' + (teacher ? '/teacher' : ''),
    headers,
    payload: {
      account: {
        first_name: label,
        username,
        email: username + '@example.test',
        password: 'test-only long password',
      },
      profile,
      preferences: { timezone: 'Asia/Kolkata' },
    },
  })
  assert.equal(result.statusCode, 201, result.body)
  const { id } = result.json().user
  ids.push(id)
  return {
    id,
    cookie: result.cookies.map((c) => c.name + '=' + c.value).join('; '),
  }
}
before(async () => {
  oldKey = process.env.AI_CREDENTIALS_KEY
  process.env.AI_CREDENTIALS_KEY = '41'.repeat(32)
  await migrate(db, {
    migrationsFolder: fileURLToPath(new URL('../drizzle', import.meta.url)),
  })
  await seedDatabase(db)
  options = await request(null, 'GET', '/onboarding/options')
  first = options.school_classes.find((s) => s.code === 'CLASS_6').id
  second = options.school_classes.find((s) => s.code === 'CLASS_7').id
  teacher = await register('teacher', 'TEACHER', '')
  peer = await register('peer', 'TEACHER', school)
  outsider = await register('other', 'STUDENT', alternate)
  student = await register('student', 'STUDENT', school)
  otherGrade = await register('older', 'STUDENT', school, second)
})
after(async () => {
  if (oldKey === undefined) delete process.env.AI_CREDENTIALS_KEY
  else process.env.AI_CREDENTIALS_KEY = oldKey
  if (attachmentId)
    await db.execute(
      sql`DELETE FROM knowledge_chunks WHERE document_id=${attachmentId}`,
    )
  if (ids.length) await db.delete(users).where(inArray(users.id, ids))
  await db
    .delete(institutions)
    .where(inArray(institutions.name, [school, alternate]))
  await app.close()
  await client.end()
})
const root = '/teachers/tasks'
const draft = (standard_id = null) => ({
  id: randomUUID(),
  title: 'Fractions',
  instructions: 'Compare 3/4 and 5/8. Show your working.',
  standard_id,
  due_at: null,
})
test('published tasks enforce current institute, grade, authorship, final submission and private reviews', async () => {
  const data = draft(first)
  const scratch = draft()
  for (const max_marks of [0, -1, 1.5, 32768, null]) {
    await request(teacher, 'POST', root, { ...scratch, max_marks }, 400)
  }
  await request(teacher, 'POST', root, scratch)
  const { id: scratchId, ...editable } = scratch
  await request(teacher, 'PATCH', root + '/' + scratchId, {
    ...editable,
    title: 'Updated',
    max_marks: 25,
    version: 1,
  })
  await request(
    teacher,
    'PATCH',
    root + '/' + scratchId,
    { ...editable, version: 1 },
    409,
  )
  await request(teacher, 'PATCH', root + '/' + scratchId, { ...editable, version: 2 })
  assert.equal((await request(teacher, 'GET', root)).items[0].max_marks, 25)
  await request(peer, 'DELETE', root + '/' + scratchId, { version: 3 }, 409)
  await request(teacher, 'DELETE', root + '/' + scratchId, { version: 3 })
  const path = root + '/' + data.id
  const answer = '/class-tasks/' + data.id + '/answer'
  await request(student, 'POST', root, data, 403)
  await request(teacher, 'POST', root, data)
  await request(teacher, 'POST', root, data)
  assert.equal((await request(teacher, 'GET', root)).items.length, 1)
  assert.equal((await request(teacher, 'GET', root)).items[0].max_marks, 100)
  assert.equal((await request(peer, 'GET', root)).items.length, 0)
  await request(
    teacher,
    'POST',
    path + '/publish',
    { version: 1, institute: school },
    409,
  )
  await request(teacher, 'PATCH', '/profile/institute', {
    name: prefix.toUpperCase() + '    ACADEMY',
  })
  await request(student, 'PUT', answer, { answer: 'Mine' }, 404)
  await request(
    peer,
    'POST',
    path + '/publish',
    { version: 1, institute: school },
    404,
  )
  await request(
    teacher,
    'POST',
    path + '/publish',
    { version: 9, institute: school },
    409,
  )
  await request(
    teacher,
    'POST',
    path + '/publish',
    { version: 1, institute: alternate },
    409,
  )
  await request(teacher, 'POST', path + '/publish', {
    version: 1,
    institute: school,
  })
  await request(teacher, 'POST', path + '/publish', {
    version: 1,
    institute: school,
  })
  const { id, ...changes } = data
  await request(teacher, 'PATCH', path, { ...changes, version: 2 }, 409)
  assert.equal((await request(peer, 'GET', root)).items[0].owned, false)
  assert.equal((await request(student, 'GET', '/class-tasks')).items[0].id, id)
  for (const user of [otherGrade, outsider]) {
    assert.equal((await request(user, 'GET', '/class-tasks')).items.length, 0)
    await request(user, 'PUT', answer, { answer: 'Mine' }, 404)
  }
  for (const user of [teacher, peer]) {
    await request(user, 'PUT', answer, { answer: 'Mine' }, 403)
    await request(user, 'POST', '/tasks/' + id + '/open', {}, 403)
  }
  await request(student, 'PUT', answer, { answer: '  ' }, 400)
  await Promise.all(
    [1, 2].map(() =>
      request(student, 'PUT', answer, { answer: '6/8 is greater than 5/8.' }),
    ),
  )
  await request(student, 'PUT', answer, { answer: 'Replacement' }, 409)
  const reviewPath = path + '/submissions'
  await request(peer, 'GET', reviewPath, undefined, 404)
  await request(
    peer,
    'PUT',
    reviewPath + '/' + student.id,
    { score: 100, feedback: 'OK' },
    409,
  )
  assert.equal((await request(teacher, 'GET', reviewPath)).items.length, 1)
  const review = { score: 100, feedback: 'Correct common denominator.' }
  await request(teacher, 'PUT', reviewPath + '/' + student.id, review)
  await request(teacher, 'PUT', reviewPath + '/' + student.id, review)
  assert.equal(
    (await request(student, 'GET', '/class-tasks')).items[0].feedback,
    review.feedback,
  )
  await request(student, 'PATCH', '/profile/institute', { name: alternate })
  assert.equal((await request(student, 'GET', '/class-tasks')).items.length, 0)
  await request(student, 'PATCH', '/profile/institute', { name: school })
  assert.equal(
    (await request(student, 'GET', '/class-tasks')).items[0].score,
    100,
  )
  const all = draft()
  await request(teacher, 'POST', root, all)
  await request(teacher, 'POST', root + '/' + all.id + '/publish', {
    version: 1,
    institute: school,
  })
  assert.equal(
    (await request(otherGrade, 'GET', '/class-tasks')).items[0].id,
    all.id,
  )
  await request(outsider, 'PATCH', '/profile/institute', { name: school })
  assert.equal((await request(outsider, 'GET', '/class-tasks')).items.length, 2)
  await db.execute(
    sql`UPDATE teacher_tasks SET due_at=now()-interval '1 minute' WHERE id=${all.id}`,
  )
  await request(
    otherGrade,
    'PUT',
    '/class-tasks/' + all.id + '/answer',
    { answer: 'Late' },
    409,
  )
})

test('the student task deck counts, filters and paginates teacher assignments alongside tutor homework', async () => {
  const grade = options.school_classes.find(c => c.code === 'CLASS_11').id
  const owner = await register('deck_teacher', 'TEACHER', alternate)
  const learner = await register('deck_student', 'STUDENT', alternate, grade)
  const task = { ...draft(grade), max_marks: 150 }
  const tutorId = randomUUID()
  await db.execute(sql`INSERT INTO homework (id,user_id,content,key_cipher,status,score,due_at)
    VALUES (${tutorId},${learner.id},'{"title":"Tutor worksheet","subject":"Tutor subject"}','unused','submitted',20,now())`)
  await request(owner, 'POST', root, task)
  await request(owner, 'POST', root, { ...task, max_marks: 25 }, 409)
  const overview = (query = '') => request(learner, 'GET', '/tasks' + query)
  assert.equal((await overview()).stats.total, 1)
  await request(owner, 'POST', root + '/' + task.id + '/publish', { version: 1, institute: alternate })
  const assigned = await overview('?status=ready')
  assert.deepEqual(assigned.items.map(i => i.id), [task.id])
  assert.equal(assigned.items[0].source, 'teacher')
  assert.equal(assigned.items[0].maxMarks, 150)
  assert.equal(assigned.items[0].subject, options.subjects[0].name)
  assert.equal(assigned.items[0].isPastDue, false)
  assert.equal(assigned.items[0].dueAt, null)
  assert.equal(assigned.stats.total, 2)
  assert.equal(assigned.stats.ready, 1)
  assert.equal(assigned.stats.completed, 1)
  assert.equal(assigned.pendingItems[0].id, task.id)
  assert.equal((await request(learner, 'GET', '/class-tasks/' + task.id)).instructions, task.instructions)
  await request(otherGrade, 'GET', '/class-tasks/' + task.id, undefined, 404)
  assert.ok(!(await request(otherGrade, 'GET', '/tasks')).items.some(i => i.id === task.id))
  await request(learner, 'PUT', '/class-tasks/' + task.id + '/answer', { answer: 'Final answer' })
  const submitted = await overview('?status=submitted')
  assert.equal(submitted.total, 2)
  assert.equal(submitted.stats.ready, 0)
  assert.equal(submitted.stats.completed, 2)
  assert.equal(submitted.stats.average_score, 20)
  assert.equal(submitted.pendingItems.length, 0)
  const filtered = '?status=submitted&subject=' + encodeURIComponent(options.subjects[0].name)
  const pendingReview = (await overview(filtered)).items[0]
  assert.equal(pendingReview.id, task.id)
  assert.equal(pendingReview.score, null)
  assert.equal(pendingReview.reviewedAt, null)
  const reviewPath = root + '/' + task.id + '/submissions/' + learner.id
  for (const score of [null, -1, 1.5, 151]) {
    const error = await request(owner, 'PUT', reviewPath, { score }, 400)
    assert.ok(error.fields.score)
  }
  await assert.rejects(db.execute(sql`UPDATE teacher_task_submissions SET score=151
    WHERE task_id=${task.id} AND student_id=${learner.id}`), e => e.cause?.code === '23514')
  assert.equal((await overview(filtered)).items[0].reviewedAt, null)
  // A missing, null or blank comment represents the same review on retry.
  await request(owner, 'PUT', reviewPath, { score: 120 })
  await request(owner, 'PUT', reviewPath, { score: 120, feedback: null })
  await request(owner, 'PUT', reviewPath, { score: 120, feedback: '   ' })
  await request(owner, 'PUT', reviewPath, { score: 119 }, 409)
  const details = await request(learner, 'GET', '/class-tasks/' + task.id)
  assert.equal(details.feedback, null)
  assert.equal(details.max_marks, 150)
  const reviewed = await overview(filtered)
  assert.equal(reviewed.stats.average_score, 50)
  assert.equal(reviewed.performanceBySubject.find(s => s.subject === options.subjects[0].name).average_score, 80)
  assert.equal(reviewed.items[0].score, 120)
  assert.ok(reviewed.items[0].reviewedAt)
  assert.equal(reviewed.total, 1)
  await db.execute(sql`INSERT INTO teacher_tasks (teacher_id,title,instructions,standard_id,institute_key,published_at,due_at)
    SELECT ${owner.id}, 'Practice ' || n, 'Try it', ${grade}, lower(${alternate}), now(), now()-interval '1 hour'
    FROM generate_series(1,51) n`)
  const overdue = await overview('?status=overdue&page=2')
  assert.equal(overdue.total, 51)
  assert.equal(overdue.items.length, 1)
  assert.equal(overdue.hasMore, false)
  assert.equal(overdue.stats.overdue, 51)
  assert.equal(overdue.stats.ready, 0)
  assert.equal((await overview('?status=ready')).items.length, 0)
  const all = await overview()
  assert.equal(all.stats.total, 53)
  assert.equal(all.hasMore, true)
  assert.equal(new Set([...all.items, ...(await overview('?page=2')).items].map(i => i.id)).size, 53)
})

test('teacher chat uses uploaded passages and saves only validated drafts once per turn', async () => {
  await request(peer, 'PUT', '/assistant/settings/providers/openai', {
    key: 'test-only',
  })
  await request(peer, 'PUT', '/assistant/settings', {
    provider: 'openai',
    model: 'gpt-example',
  })
  const upload = await app.inject({
    method: 'POST',
    url: '/api/assistant/attachments',
    headers: {
      ...headers,
      cookie: peer.cookie,
      'content-type': 'application/octet-stream',
      'x-attachment-name': 'lesson.txt',
      'x-attachment-mime': 'text/plain',
    },
    payload: Buffer.from(
      'In the greenhouse experiment, compare rates of water loss in two pots. Record your observations.',
    ),
  })
  assert.equal(upload.statusCode, 201, upload.body)
  attachmentId = upload.json().id
  const message = {
    requestId: randomUUID(),
    message: 'Create a 25-mark practice task like this document for class 6.',
    attachmentIds: [upload.json().id],
    workspace: { page: 'tasks' },
  }
  output = JSON.stringify({
    action: 'draft',
    title: 'Water loss',
    max_marks: 25,
    instructions: 'Compare the two pots and explain the difference.',
    standard_id: first,
  })
  const reply = await request(peer, 'POST', '/assistant/chat', message)
  assert.equal(reply.message.usage.teacherTaskId, message.requestId)
  assert.match(calls.at(-1).messages[0].content, /assist a teacher/)
  assert.ok(
    calls
      .at(-1)
      .messages.some((m) => m.content.includes('greenhouse experiment')),
  )
  assert.equal(
    (await request(peer, 'POST', '/assistant/chat', message)).message.content,
    reply.message.content,
  )
  const records = (await request(peer, 'GET', root)).items.filter(
    (item) => item.id === message.requestId,
  )
  assert.equal(records.length, 1)
  assert.equal(records[0].published_at, null)
  assert.equal(records[0].standard_id, first)
  assert.equal(records[0].max_marks, 25)
  const [jobs] =
    await db.execute(sql`SELECT (SELECT count(*) FROM homework_jobs WHERE turn_id=${message.requestId}) +
    (SELECT count(*) FROM assessment_jobs WHERE id=${message.requestId}) AS total`)
  assert.equal(Number(jobs.total), 0)
  output = JSON.stringify({
    action: 'drafts',
    tasks: [
      {
        title: 'Observation',
        instructions: 'Describe a change in the first pot.',
        standard_id: first,
      },
      {
        title: 'Comparison',
        instructions: 'Compare the results from both pots.',
        standard_id: null,
      },
    ],
  })
  const batchBody = {
    requestId: randomUUID(),
    message: 'Make two separate tasks about this experiment.',
    conversationId: reply.conversationId,
  }
  const batch = await request(peer, 'POST', '/assistant/chat', batchBody)
  assert.equal(batch.message.usage.teacherTaskIds.length, 2)
  const batchRetry = await request(peer, 'POST', '/assistant/chat', batchBody)
  assert.deepEqual(
    batchRetry.message.usage.teacherTaskIds,
    batch.message.usage.teacherTaskIds,
  )
  output = JSON.stringify({
    action: 'reply',
    message: 'Select the audience in Tasks.',
  })
  const chat = await request(peer, 'POST', '/assistant/chat', {
    requestId: randomUUID(),
    message: 'How do I publish?',
  })
  assert.equal(chat.message.content, 'Select the audience in Tasks.')
  output = 'incomplete'
  const failed = randomUUID()
  await request(
    peer,
    'POST',
    '/assistant/chat',
    { requestId: failed, message: 'Prepare another sheet.' },
    502,
  )
  assert.ok(
    !(await request(peer, 'GET', root)).items.some(
      (item) => item.id === failed,
    ),
  )
})
