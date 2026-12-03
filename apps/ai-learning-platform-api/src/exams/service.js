import { sql } from 'drizzle-orm'
import { timingSafeEqual } from 'node:crypto'
import { newToken, tokenHash } from '../auth/security.js'
import { seal, unseal } from '../assistant/secrets.js'
import { fail } from '../http/validation.js'
import { ensureNoActiveQuiz, userLock } from '../quiz/service.js'
import { cameraSignals } from './contracts.js'

const lease = sql`interval '45 seconds'`
const safeView = sql`id,kind,subject,title,minutes,question_count,status,warnings,deadline,finished_at,end_reason,
  published_at,CASE WHEN status='PUBLISHED' AND published_at<=now() THEN result ELSE NULL END AS result`

export async function expireExams(db, owner) {
  await db.execute(sql`UPDATE learning_exams SET status='SUBMITTED',finished_at=least(deadline,camera_until),
      end_reason=CASE WHEN deadline<=camera_until THEN 'time_limit' ELSE 'supervision_interrupted' END
    WHERE status='ACTIVE' AND (deadline<=now() OR camera_until<=now()) ${owner ? sql`AND user_id=${owner}` : sql``}`)
}
export async function examList(db, owner, limit = 100) {
  return db.execute(sql`SELECT ${safeView} FROM learning_exams WHERE user_id=${owner} AND status NOT IN ('GENERATING','DECLINED')
    ORDER BY created_at DESC LIMIT ${limit}`)
}
export async function ensureNoActiveExam(db, owner) {
  const rows = await db.execute(
    sql`SELECT 1 FROM learning_exams WHERE user_id=${owner} AND status='ACTIVE' AND deadline>now() AND camera_until>now()`,
  )
  if (rows.length)
    fail('Finish your supervised exam to use the learning workspace.', 423)
}
export async function inspectFrame(frame, fetcher = fetch) {
  const secret = process.env.KNOWLEDGE_INTERNAL_TOKEN
  if (!secret) fail('Camera checks are unavailable. Try again shortly.', 503)
  const bytes = Buffer.from(frame, 'base64')
  if (bytes.length > 98304 || bytes[0] !== 255 || bytes[1] !== 216)
    fail('Send a valid JPEG camera frame.', 422)
  let response
  try {
    response = await fetcher(
      (process.env.PYTHON_SERVICE_URL || 'http://python:8000').replace(
        /\/$/,
        '',
      ) + '/internal/exams/frame',
      {
        method: 'POST',
        headers: {
          Authorization: 'Bearer ' + secret,
          'Content-Type': 'image/jpeg',
        },
        signal: AbortSignal.timeout(6000),
        body: bytes,
      },
    )
  } catch {
    fail(
      'Camera checks are unavailable. Keep the camera connected and retry.',
      503,
    )
  }
  if (!response.ok)
    fail(
      response.status === 422
        ? 'The camera frame could not be read.'
        : 'Camera checks are temporarily unavailable.',
      response.status === 422 ? 422 : 503,
    )
  const { signal } = await response.json()
  if (!cameraSignals.includes(signal))
    fail('Camera check returned an invalid reading.', 503)
  return signal
}
export async function startExam(db, owner, id, session, frame, fetcher) {
  const available = await db.execute(
    sql`SELECT 1 FROM learning_exams WHERE id=${id} AND user_id=${owner} AND status='READY'`,
  )
  if (!available.length) fail('This exam is unavailable.', 409)
  const signal = await inspectFrame(frame, fetcher)
  if (signal !== 'clear') return { started: false, signal }
  return db.transaction(async (tx) => {
    await userLock(tx, owner)
    await expireExams(tx, owner)
    await ensureNoActiveExam(tx, owner)
    await ensureNoActiveQuiz(tx, owner)
    const token = newToken()
    const [exam] =
      await tx.execute(sql`UPDATE learning_exams SET status='ACTIVE',session_hash=${session},access_hash=${tokenHash(token)},
      deadline=now()+make_interval(mins=>minutes),camera_until=now()+${lease},last_frame_hash=${tokenHash(frame)}
      WHERE id=${id} AND user_id=${owner} AND status='READY' RETURNING id,title,minutes,deadline,paper_cipher`)
    if (!exam) fail('This exam was already started.', 409)
    const paper = JSON.parse(
      unseal(exam.paper_cipher, owner, 'exam-paper:' + id),
    )
    return {
      started: true,
      id,
      title: exam.title,
      deadline: exam.deadline,
      serverNow: new Date(),
      token,
      questions: paper.questions.map(({ prompt, marks }) => ({
        prompt,
        marks,
      })),
    }
  })
}

async function binding(db, identity, locked = false) {
  const { owner, id, session, token } = identity
  if (typeof token !== 'string' || !/^[A-Za-z0-9_-]{43}$/.test(token))
    fail('Exam session unavailable.', 403)
  const [row] =
    await db.execute(sql`SELECT id,session_hash,access_hash,status,warnings,last_warning_at,incidents,
    camera_seq,signal,signal_since,last_frame_hash,answer_seq,question_count,deadline,camera_until,end_reason,
    clock_timestamp() AS current_time FROM learning_exams WHERE id=${id} AND user_id=${owner} ${locked ? sql`FOR UPDATE` : sql``}`)
  if (
    !row?.access_hash ||
    row.session_hash !== session ||
    !timingSafeEqual(
      Buffer.from(tokenHash(token)),
      Buffer.from(row.access_hash),
    )
  )
    fail('Exam session unavailable.', 403)
  return row
}

function state(row) {
  return {
    status: row.status,
    warnings: row.warnings,
    reason: row.end_reason,
    signal: row.signal || 'clear',
    savedSeq: row.answer_seq,
  }
}
export async function changeExam(db, identity, action, input, fetcher) {
  const { owner, id } = identity
  let observed
  if (action === 'camera') {
    const before = await binding(db, identity)
    if (before.status !== 'ACTIVE') return state(before)
    if (input.seq > before.camera_seq)
      observed = await inspectFrame(input.frame, fetcher)
  }
  return db.transaction(async (tx) => {
    await expireExams(tx, owner)
    const row = await binding(tx, identity, true)
    if (row.status !== 'ACTIVE') return state(row)
    const now = +new Date(row.current_time)
    let warning
    if (action === 'camera' && observed && input.seq > row.camera_seq) {
      const hash = tokenHash(input.frame)
      if (hash === row.last_frame_hash)
        return { ...state(row), signal: 'frozen' }
      const since =
        row.signal === observed &&
        row.signal_since &&
        now - (+new Date(row.camera_until) - 45000) <= 12000
          ? new Date(row.signal_since)
          : new Date(now)
      await tx.execute(sql`UPDATE learning_exams SET camera_seq=${input.seq},camera_until=now()+${lease},
        last_frame_hash=${hash},signal=${observed},signal_since=${since.toISOString()} WHERE id=${id}`)
      row.signal = observed
      if (observed !== 'clear' && now - +since >= 15000) warning = observed
    }
    if (
      action === 'incident' &&
      !row.incidents.some((e) => e.eventId === input.eventId)
    )
      warning = input.signal
    // Coalesce the blur, hidden, and fullscreen events from a single departure.
    const cooldown = action === 'camera' ? 20000 : 3000
    if (
      warning &&
      (!row.last_warning_at || now - +new Date(row.last_warning_at) >= cooldown)
    ) {
      row.warnings++
      if (row.warnings === 3) {
        row.status = 'FAILED'
        row.end_reason = 'three_warnings'
      }
      const incident = {
        signal: warning,
        time: new Date(now).toISOString(),
        eventId: input.eventId ?? null,
      }
      await tx.execute(sql`UPDATE learning_exams SET warnings=${row.warnings},last_warning_at=now(),
        incidents=incidents || ${JSON.stringify([incident])}::jsonb,status=${row.status},
        end_reason=${row.end_reason},finished_at=CASE WHEN ${row.status}='FAILED' THEN now() ELSE finished_at END WHERE id=${id}`)
    }
    if (action === 'save' || action === 'submit') {
      if (input.answers.length !== row.question_count)
        fail('The answers do not match this exam.', 400)
      if (input.seq > row.answer_seq) {
        const cipher = seal(
          JSON.stringify(input.answers),
          owner,
          'exam-answers:' + id,
        )
        await tx.execute(
          sql`UPDATE learning_exams SET answers_cipher=${cipher},answer_seq=${input.seq} WHERE id=${id}`,
        )
        row.answer_seq = input.seq
      }
      if (action === 'submit') {
        row.status = 'SUBMITTED'
        row.end_reason = 'student_submitted'
        await tx.execute(
          sql`UPDATE learning_exams SET status='SUBMITTED',finished_at=now(),end_reason='student_submitted' WHERE id=${id}`,
        )
      }
    }
    return state(row)
  })
}
