// Operator-only entry point inside the backend container. No student HTTP route imports it.
import { sql } from 'drizzle-orm'
import { z } from 'zod'
import { connectDatabase } from '../db/client.js'
import { unseal } from '../assistant/secrets.js'

async function review(db, command, id) {
  if (command === 'list')
    return db.execute(sql`SELECT id,subject,title,status,finished_at,end_reason FROM learning_exams
    WHERE status IN ('SUBMITTED','FAILED') ORDER BY finished_at LIMIT 100`)
  if (!['read', 'publish'].includes(command))
    throw Error(
      'Use list, read <id>, or publish <id> with review JSON on stdin.',
    )
  z.uuid().parse(id)
  let grading
  if (command === 'publish') {
    let input = ''
    for await (const chunk of process.stdin) {
      input += chunk
      if (input.length > 16000) throw Error('Review too long.')
    }
    grading = z
      .object({
        marks: z.array(z.number().int().min(0)).min(1).max(12),
        feedback: z.string().trim().min(1).max(4000),
      })
      .strict()
      .parse(JSON.parse(input))
  }
  return db.transaction(async (tx) => {
    const [row] = await tx.execute(
      sql`SELECT * FROM learning_exams WHERE id=${id} AND status IN ('SUBMITTED','FAILED') FOR UPDATE`,
    )
    if (!row) throw Error('This paper is unavailable for review.')
    const paper = JSON.parse(
      unseal(row.paper_cipher, row.user_id, 'exam-paper:' + id),
    )
    const answers = row.answers_cipher
      ? JSON.parse(
          unseal(row.answers_cipher, row.user_id, 'exam-answers:' + id),
        )
      : []
    if (command === 'read')
      return {
        id,
        title: row.title,
        subject: row.subject,
        status: row.status,
        endReason: row.end_reason,
        warnings: row.incidents,
        questions: paper.questions.map((q, i) => ({
          ...q,
          answer: answers[i] || '',
        })),
      }
    if (
      grading.marks.length !== paper.questions.length ||
      grading.marks.some((mark, i) => mark > paper.questions[i].marks)
    )
      throw Error(
        'Supply one mark within the available points for every question.',
      )
    const result = {
      ...grading,
      score: grading.marks.reduce((a, b) => a + b, 0),
      outOf: paper.questions.reduce((n, q) => n + q.marks, 0),
    }
    await tx.execute(
      sql`UPDATE learning_exams SET status='PUBLISHED',result=${JSON.stringify(result)}::jsonb,published_at=now() WHERE id=${id}`,
    )
    return { id, status: 'PUBLISHED' }
  })
}
const { db, client } = connectDatabase(process.env.DATABASE_URL, { max: 1 })
try {
  console.log(
    JSON.stringify(await review(db, process.argv[2], process.argv[3]), null, 2),
  )
} catch (error) {
  console.error(error.message)
  process.exitCode = 1
} finally {
  await client.end()
}
