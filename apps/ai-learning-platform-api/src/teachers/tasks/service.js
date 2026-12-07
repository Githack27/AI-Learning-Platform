import { sql } from 'drizzle-orm'
import { fail } from '../../http/validation.js'

const pageSize = 25
const normalize = (name) =>
  sql`nullif(lower(btrim(regexp_replace(${name}, '[[:space:]]+', ' ', 'g'))), '')`
const teacherInstitute = (
  id,
) => sql`(SELECT ${normalize(sql`d.institution_name`)}
  FROM teacher_details d JOIN learner_profiles p ON p.id=d.learner_profile_id
  WHERE p.user_id=${id})`

// Use the student's current enrolment for both reads and writes, including direct-ID requests.
const eligible = (id) => sql`t.published_at IS NOT NULL AND EXISTS (
  SELECT 1 FROM learner_profiles p
  LEFT JOIN school_learner_details s ON s.learner_profile_id=p.id
  LEFT JOIN college_learner_details c ON c.learner_profile_id=p.id
  JOIN institutions i ON i.id=coalesce(s.institution_id,c.institution_id)
  WHERE p.user_id=${id} AND t.institute_key=${normalize(sql`i.name`)}
    AND (t.standard_id IS NULL OR t.standard_id=s.school_class_id)
)`
const fields = sql`t.id, t.title, t.instructions, t.max_marks, t.standard_id, sc.name AS standard,
  t.due_at, t.published_at, t.version, concat_ws(' ',u.first_name,u.last_name) AS teacher`
const fromTasks = sql`FROM teacher_tasks t JOIN users u ON u.id=t.teacher_id
  LEFT JOIN school_classes sc ON sc.id=t.standard_id`
const windowFor = (page) =>
  sql`LIMIT ${pageSize + 1} OFFSET ${(page - 1) * pageSize}`
function paged(rows) {
  return { items: rows.slice(0, pageSize), hasMore: rows.length > pageSize }
}

export async function listTeacherTasks(db, id, page) {
  return paged(
    await db.execute(sql`SELECT ${fields}, t.institute_key AS published_institute, t.teacher_id=${id} AS owned,
    CASE WHEN t.teacher_id=${id} THEN (SELECT count(*)::int FROM teacher_task_submissions a
      WHERE a.task_id=t.id) END AS submissions
    ${fromTasks} WHERE t.teacher_id=${id} OR
      (t.published_at IS NOT NULL AND t.institute_key=${teacherInstitute(id)})
    ORDER BY t.created_at DESC,t.id ${windowFor(page)}`),
  )
}

function studentDetails(id) {
  return sql`SELECT ${fields}, a.answer, a.submitted_at, a.feedback, a.score, a.reviewed_at
    ${fromTasks} LEFT JOIN teacher_task_submissions a ON a.task_id=t.id AND a.student_id=${id}
    WHERE ${eligible(id)}`
}

export async function listStudentTasks(db, id, page) {
  return paged(
    await db.execute(sql`${studentDetails(id)} ORDER BY t.published_at DESC,t.id ${windowFor(page)}`),
  )
}

export async function readStudentTask(db, student, id) {
  const [task] = await db.execute(sql`${studentDetails(student)} AND t.id=${id}`)
  if (!task) fail('Task not found.', 404)
  return task
}

// A summary has the same columns as a tutor task. Answers and instructions are read on open.
export function teacherTaskDeckRows(student) {
  return sql`SELECT t.id, 'teacher' AS source, t.title, subject.name AS subject,
    NULL::text AS chapter, NULL::text AS "assignedContext", NULL::int AS "estimatedMinutes",
    NULL::text AS confidence, CASE WHEN a.submitted_at IS NULL THEN 'ready' ELSE 'submitted' END AS status,
    a.score, t.max_marks AS "maxMarks", NULL::jsonb AS feedback, t.version, t.published_at AS "assignedAt", t.due_at AS "dueAt",
    a.submitted_at AS "submittedAt", concat_ws(' ',u.first_name,u.last_name) AS teacher, a.reviewed_at AS "reviewedAt"
    FROM teacher_tasks t JOIN users u ON u.id=t.teacher_id
    JOIN learner_profiles p ON p.user_id=u.id JOIN teacher_details d ON d.learner_profile_id=p.id
    JOIN subjects subject ON subject.id=d.subject_id
    LEFT JOIN teacher_task_submissions a ON a.task_id=t.id AND a.student_id=${student}
    WHERE ${eligible(student)}`
}

// Bound the dashboard and assistant views independently of the full task and answer text.
export async function classTaskSummaries(db, id) {
  const rows =
    await db.execute(sql`SELECT t.id,t.title,t.due_at AS "dueAt",a.submitted_at AS "submittedAt",
    a.score,t.max_marks AS "maxMarks",left(a.feedback,400) AS feedback, (t.due_at IS NOT NULL AND t.due_at<=now()) AS closed,
    count(*) over()::int AS total FROM teacher_tasks t
    LEFT JOIN teacher_task_submissions a ON a.task_id=t.id AND a.student_id=${id}
    WHERE ${eligible(id)} ORDER BY (a.submitted_at IS NULL AND (t.due_at IS NULL OR t.due_at>now())) DESC,
      t.published_at DESC,t.id LIMIT 50`)
  const total = rows[0]?.total ?? 0
  return {
    items: rows.map(({ total: _total, ...row }) => row),
    total,
    omitted: total - rows.length,
  }
}

export async function saveTask(db, teacher, id, data) {
  if (data.standard_id != null) {
    const [standard] = await db.execute(
      sql`SELECT id FROM school_classes WHERE id=${data.standard_id} AND is_active`,
    )
    if (!standard) fail('Choose an available standard.', 400)
  }
  if (data.version != null) {
    const [updated] =
      await db.execute(sql`UPDATE teacher_tasks SET title=${data.title},
      instructions=${data.instructions}, standard_id=${data.standard_id}, due_at=${data.due_at},
      max_marks=coalesce(${data.max_marks ?? null},max_marks), version=version+1
      WHERE id=${id} AND teacher_id=${teacher} AND published_at IS NULL AND version=${data.version}
      RETURNING id,version`)
    if (!updated)
      fail('This draft changed or is no longer editable. Refresh Tasks.', 409)
    return updated
  }
  const [saved] = await db.execute(sql`INSERT INTO teacher_tasks
    (id, teacher_id, title, instructions, standard_id, due_at, max_marks)
    VALUES (${id},${teacher},${data.title},${data.instructions},${data.standard_id},${data.due_at},${data.max_marks})
    ON CONFLICT (id) DO NOTHING RETURNING id,version`)
  if (saved) return saved
  const [existing] =
    await db.execute(sql`SELECT id,version FROM teacher_tasks WHERE id=${id}
    AND teacher_id=${teacher} AND title=${data.title} AND instructions=${data.instructions} AND max_marks=${data.max_marks}
    AND standard_id IS NOT DISTINCT FROM ${data.standard_id} AND due_at IS NOT DISTINCT FROM ${data.due_at}`)
  if (!existing) fail('This draft changed. Refresh Tasks.', 409)
  return existing
}

export async function discardDraft(db, teacher, id, version) {
  const [removed] =
    await db.execute(sql`DELETE FROM teacher_tasks WHERE id=${id} AND teacher_id=${teacher}
    AND published_at IS NULL AND version=${version} RETURNING id`)
  if (!removed)
    fail('This draft changed or is unavailable. Refresh Tasks.', 409)
  return removed
}

export async function publishTask(db, teacher, id, { version, institute }) {
  return db.transaction(async (tx) => {
    const [task] =
      await tx.execute(sql`SELECT published_at,version,standard_id FROM teacher_tasks
      WHERE teacher_id=${teacher} AND id=${id} FOR UPDATE`)
    if (!task) fail('Task not found.', 404)
    if (task.published_at) return { id }
    if (task.version !== version)
      fail('Refresh the draft before publishing.', 409)
    const [profile] = await tx.execute(
      sql`SELECT ${teacherInstitute(teacher)} AS institute, ${normalize(sql`${institute}::text`)} AS expected`,
    )
    if (!profile.institute)
      fail('Add your institute in Profile before publishing.', 409)
    if (profile.institute !== profile.expected)
      fail('Your institute changed. Reopen Profile before publishing.', 409)
    if (task.standard_id != null) {
      const [standard] = await tx.execute(
        sql`SELECT id FROM school_classes WHERE id=${task.standard_id} AND is_active`,
      )
      if (!standard)
        fail('Edit the draft and choose an available standard.', 409)
    }
    const [published] =
      await tx.execute(sql`UPDATE teacher_tasks SET published_at=now(),
      institute_key=${profile.institute},version=version+1 WHERE id=${id}
      AND (due_at IS NULL OR due_at>now()) RETURNING id`)
    if (!published) fail('Choose a future due date before publishing.', 409)
    return published
  })
}

export async function submitAnswer(db, student, id, answer) {
  const [saved] =
    await db.execute(sql`INSERT INTO teacher_task_submissions(task_id,student_id,answer)
    SELECT t.id,${student},${answer} FROM teacher_tasks t WHERE t.id=${id} AND ${eligible(student)}
    AND (t.due_at IS NULL OR t.due_at>now()) ON CONFLICT DO NOTHING RETURNING submitted_at`)
  if (saved) return saved
  const [prior] =
    await db.execute(sql`SELECT a.answer,a.submitted_at FROM teacher_tasks t
    LEFT JOIN teacher_task_submissions a ON a.task_id=t.id AND a.student_id=${student}
    WHERE t.id=${id} AND ${eligible(student)}`)
  if (!prior) fail('Task not found.', 404)
  if (prior.answer === answer) return { submitted_at: prior.submitted_at }
  fail(
    prior.submitted_at
      ? 'Your final answer was already submitted.'
      : 'The due date has passed.',
    409,
  )
}

export async function listSubmissions(db, teacher, id, page) {
  const [task] = await db.execute(
    sql`SELECT id FROM teacher_tasks WHERE id=${id} AND teacher_id=${teacher}`,
  )
  if (!task) fail('Task not found.', 404)
  return paged(
    await db.execute(sql`SELECT a.student_id, concat_ws(' ',u.first_name,u.last_name) AS student,
    u.username, a.answer, a.submitted_at, a.score, a.feedback, a.reviewed_at
    FROM teacher_task_submissions a JOIN users u ON u.id=a.student_id WHERE a.task_id=${id}
    ORDER BY a.submitted_at DESC,a.student_id ${windowFor(page)}`),
  )
}

export async function reviewAnswer(
  db,
  teacher,
  id,
  student,
  { score, feedback },
) {
  const [saved] =
    await db.execute(sql`UPDATE teacher_task_submissions a SET score=${score},
    feedback=${feedback},reviewed_at=coalesce(a.reviewed_at,now()) FROM teacher_tasks t
    WHERE a.task_id=t.id AND t.teacher_id=${teacher} AND t.id=${id} AND a.student_id=${student}
    AND ${score} <= t.max_marks
    AND (a.reviewed_at IS NULL OR (a.score=${score} AND a.feedback IS NOT DISTINCT FROM ${feedback}))
    RETURNING a.reviewed_at`)
  if (saved) return saved
  const [submission] = await db.execute(sql`SELECT t.max_marks FROM teacher_tasks t
    JOIN teacher_task_submissions a ON a.task_id=t.id
    WHERE t.id=${id} AND t.teacher_id=${teacher} AND a.student_id=${student}`)
  if (submission && score > submission.max_marks)
    fail(`Enter a score from 0 to ${submission.max_marks}.`, 400, 'score')
  fail('This submission is unavailable or already reviewed. Refresh submissions.', 409)
}
