import { randomUUID } from 'node:crypto'
import { sql } from 'drizzle-orm'
import { providerCredentials } from '../assistant/settings.js'
import { runSkill } from '../assistant/skills.js'
import { seal } from '../assistant/secrets.js'
import { academicYear } from '../knowledge/routes.js'
import { indiaMonth } from '../quiz/service.js'
import { textbookKey } from '../knowledge/textbooks.js'
import { eligibleMilestones } from './contracts.js'
import { syllabusCoverage } from './outline.js'

// Use the publisher's chapter manifest as the denominator. Unvisited chapters still count.
export async function queueLearningExams(
  db,
  owner,
  turn,
  chapter,
  curriculum,
  outlineOptions,
) {
  if (
    !Object.keys(chapter.progress).length ||
    !curriculum.boardCode ||
    !curriculum.grade
  )
    return
  const { boardCode, grade, startYear, endYear } = curriculum
  const year =
    startYear && endYear === startYear + 1
      ? `${startYear}-${String(endYear).slice(-2)}`
      : academicYear()
  const language = (curriculum.language || 'English').toLowerCase()
  const gradeNumber = grade.replace('CLASS_', '')
  const catalogKey = textbookKey({
    boardCode,
    grade: gradeNumber,
    academicYear: year,
    language,
  })
  const rows = await db.execute(sql`
    WITH books AS (
      SELECT r.id,r.subject,r.metadata FROM learning_resources r
      WHERE r.visibility='GLOBAL' AND r.status='APPROVED' AND r.resource_type='TEXTBOOK'
        AND NOT r.is_portal AND r.board_code=${boardCode} AND r.grade=${gradeNumber}
        AND r.academic_year IN ('ANY',${year}) AND lower(r.language_code)=${language}
    ), subject_books AS (
      SELECT * FROM books WHERE subject IN (SELECT b.subject FROM books b
        JOIN resource_files f ON f.resource_id=b.id WHERE f.document_id=${chapter.document_id})
    )
    SELECT b.subject,b.id AS book_id,b.metadata->'chapters' AS manifest,
      b.metadata->'chapterInventoryComplete' = 'true'::jsonb AS manifest_complete,
      b.metadata->>'bookCode' AS book_code,b.metadata->'subjectBookCodes' AS book_codes,
      EXISTS (SELECT 1 FROM textbook_catalogs WHERE cache_key=${catalogKey} AND status='READY') AS catalog_ready,
      f.source_url,lc.plan->>'chapter' AS chapter,lc.completed_at,
      (SELECT jsonb_agg(t->>'title') FROM jsonb_array_elements(lc.plan->'topics') t
       WHERE lc.progress ? (t->>'id')) AS topics
    FROM subject_books b LEFT JOIN resource_files f ON f.resource_id=b.id
    LEFT JOIN source_documents d ON d.id=f.document_id
    LEFT JOIN learning_chapters lc ON lc.document_id=d.id AND lc.source_checksum=d.checksum
      AND lc.user_id=${owner} AND lc.plan->'curriculum'=${JSON.stringify(curriculum)}::jsonb
    ORDER BY b.subject,b.id,f.position`)
  const subject = rows[0]?.subject || chapter.plan.subject
  const resources = rows.filter((r) => r.subject === subject)
  const inventory = new Map(),
    learned = new Map()
  let inventoryKnown = resources.length > 0
  const bookCodes = new Set(resources.map((r) => r.book_code))
  for (const row of resources) {
    if (!inventory.has(row.book_id)) {
      const manifest = Array.isArray(row.manifest) ? row.manifest : []
      // Older NCERT partial discoveries have one fallback PDF and no complete manifest.
      if (!(manifest.length > 1 || row.manifest_complete === true))
        inventoryKnown = false
      if (Array.isArray(row.book_codes) && row.book_codes.length) {
        if (row.book_codes.some((code) => !bookCodes.has(code)))
          inventoryKnown = false
      } else if (!row.catalog_ready) inventoryKnown = false
      inventory.set(
        row.book_id,
        manifest.map((entry) => entry.url),
      )
    }
    if (row.source_url && row.topics?.length) learned.set(row.source_url, row)
  }
  const expected = new Set([...inventory.values()].flat())
  const chapters = [...learned.values()].filter((r) =>
    expected.has(r.source_url),
  )
  let complete = chapters.filter((r) => r.completed_at),
    total = expected.size
  if (!inventoryKnown && outlineOptions) {
    const scope = { subject, boardCode, gradeNumber, year, language }
    const verified = await syllabusCoverage(
      db,
      owner,
      scope,
      curriculum,
      outlineOptions,
    )
    if (verified) {
      complete = verified.completed
      total = verified.total
      inventoryKnown = true
    }
  }
  const fresh = Object.values(chapter.progress).some(
    (e) => e.turnId === turn.id,
  )
  const milestones = eligibleMilestones({
    complete: complete.length,
    total,
    inventoryKnown,
    verifiedTopics: fresh ? Object.keys(chapter.progress).length : 0,
  })
  let assignedCompulsory = false
  for (const kind of milestones) {
    if (kind === 'MONTHLY' && assignedCompulsory) continue
    const monthly = kind === 'MONTHLY'
    const evidence = monthly
      ? [
          {
            chapter: chapter.plan.chapter,
            topics: chapter.plan.topics
              .filter((t) => Object.hasOwn(chapter.progress, t.id))
              .map((t) => t.title),
          },
        ]
      : complete.map((r) => ({
          chapter: r.chapter,
          topics: r.topics.slice(0, 8),
        }))
    const key = monthly
      ? 'MONTHLY:' + indiaMonth()
      : JSON.stringify([kind, boardCode, grade, year, language, subject])
    const created =
      await db.execute(sql`INSERT INTO learning_exams(user_id,milestone_key,kind,subject,turn_id,coverage,next_job_at)
      SELECT ${owner}::uuid,${key},${kind},${subject},${turn.id}::uuid,${JSON.stringify({ boardCode, grade, year, chapters: evidence })}::jsonb,now()
      WHERE NOT ${monthly}::boolean OR NOT EXISTS (SELECT 1 FROM learning_exams
        WHERE user_id=${owner} AND turn_id=${turn.id} AND kind IN ('HALF','FULL'))
      ON CONFLICT(user_id,milestone_key) DO UPDATE SET status='GENERATING',
        subject=excluded.subject,coverage=excluded.coverage,turn_id=excluded.turn_id,next_job_at=now(),retries=0
        WHERE learning_exams.status='DECLINED' AND learning_exams.kind='MONTHLY'
          AND learning_exams.coverage<>excluded.coverage RETURNING id`)
    if (!monthly && created.length) assignedCompulsory = true
  }
}

export async function generateNextExam(db, options) {
  const token = randomUUID()
  const [job] =
    await db.execute(sql`UPDATE learning_exams SET job_token=${token},next_job_at=now()+interval '4 minutes',retries=retries+1
    WHERE id=(SELECT id FROM learning_exams WHERE status='GENERATING' AND next_job_at<=now()
      ORDER BY next_job_at FOR UPDATE SKIP LOCKED LIMIT 1) RETURNING id,user_id,turn_id,kind,subject,coverage,retries,milestone_key`)
  if (!job) return
  const monthExpired = () =>
    job.kind === 'MONTHLY' && job.milestone_key !== 'MONTHLY:' + indiaMonth()
  const retire = () =>
    db.execute(sql`UPDATE learning_exams SET status='DECLINED',job_token=null,next_job_at=null
    WHERE id=${job.id} AND job_token=${token}`)
  if (monthExpired()) return retire()
  try {
    const credentials = await providerCredentials(db, job.user_id)
    // Keep broad coverage on small models by sampling across the entire portion.
    const chapters = job.coverage.chapters
    const slots = Math.min(
      chapters.length,
      40,
      Math.max(
        3,
        Math.floor((credentials.model.contextWindow || 32768) / 1500),
      ),
    )
    const sampled = Array.from({ length: slots }, (_, i) => {
      const chapter =
        chapters[
          slots < 2 ? 0 : Math.round((i * (chapters.length - 1)) / (slots - 1))
        ]
      return { chapter: chapter.chapter, topics: chapter.topics.slice(0, 5) }
    })
    const { value } = await runSkill('exam_create', {
      ...options,
      credentials,
      input: {
        milestone: job.kind,
        subject: job.subject,
        ...job.coverage,
        totalCoveredChapters: chapters.length,
        chapters: sampled,
      },
    })
    if (monthExpired()) return retire()
    if (!value.assign && job.kind !== 'MONTHLY')
      throw Error('Missing compulsory paper.')
    await db.transaction(async (tx) => {
      const paper = value.assign
        ? seal(JSON.stringify(value), job.user_id, 'exam-paper:' + job.id)
        : null
      const updated =
        await tx.execute(sql`UPDATE learning_exams SET status=${value.assign ? 'READY' : 'DECLINED'},
        title=${value.title || null}, minutes=${value.minutes || null},question_count=${value.questions?.length || null},
        paper_cipher=${paper},next_job_at=null,job_token=null WHERE id=${job.id} AND job_token=${token} RETURNING id`)
      if (updated.length && value.assign && job.turn_id)
        await tx.execute(
          sql`UPDATE chat_turns SET assistant_content=assistant_content || ${'\n\nYour ' + job.subject + ' written exam is ready. Open Exams to see the details and check your camera.'} WHERE id=${job.turn_id}`,
        )
    })
  } catch (error) {
    await db.execute(sql`UPDATE learning_exams SET next_job_at=now()+make_interval(mins=>${Math.min(360, 2 ** Math.min(job.retries, 9))}),job_token=null
      WHERE id=${job.id} AND job_token=${token}`)
    throw error
  }
}
