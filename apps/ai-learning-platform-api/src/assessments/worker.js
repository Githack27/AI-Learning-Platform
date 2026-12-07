import { recallTerms } from '../assistant/recall.js'
import { queueLearningExams } from '../exams/generation.js'
import { randomUUID } from 'node:crypto'
import { and, eq, desc, inArray, sql } from 'drizzle-orm'
import {
  assessmentJobs,
  assessments,
  assessmentSubmissions,
  learningChapters,
} from '../db/assessment-schema.js'
import { chatTurns, chatConversations } from '../db/assistant-schema.js'
import { sourceDocuments } from '../db/knowledge-schema.js'
import { users } from '../db/schema.js'
import { readProfile, publicUser } from '../auth/profile.js'
import { providerCredentials } from '../assistant/settings.js'
import { runSkill } from '../assistant/skills.js'
import { seal, unseal } from '../assistant/secrets.js'
import { readOriginal } from '../knowledge/storage.js'
import { decryptPdf, pythonDocument } from './documents.js'
import { chapterReady, validateEvidence, computeGrade } from './contracts.js'
import { createAssessment, ownedAssessment } from './service.js'
import { transcribePage } from './transcription.js'

export async function trackChapterLearning(db, owner, turn, options) {
  const [user] = await db
    .select(publicUser)
    .from(users)
    .where(and(eq(users.id, owner), eq(users.is_active, true)))
  if (!user || user.role_code !== 'STUDENT') return
  const profile = await readProfile(db, user),
    details = profile.profile.details || {},
    curriculum = {
      learnerType: profile.profile.learner_type_code,
      boardCode: details.board_code,
      grade: details.class_code,
      startYear: details.academic_start_year,
      endYear: details.academic_end_year,
      language: profile.preferences?.language,
    }
  const credentials = await providerCredentials(db, owner)
  const call = (name, input) =>
    runSkill(name, { credentials, input, ...options })
  const examOutline = { call, cache: options.cache, contextWindow: credentials.model.contextWindow }
  const cited = [
    ...new Set((turn.citations || []).map((c) => c.documentId)),
  ].slice(0, 2)
  const recent = await db
    .select()
    .from(learningChapters)
    .where(eq(learningChapters.user_id, owner))
    .orderBy(desc(learningChapters.created_at))
    .limit(2)
  const documentIds = [
    ...new Set([...cited, ...recent.map((c) => c.document_id)]),
  ].slice(0, 2)
  if (!documentIds.length) return
  const documents = await db
    .select()
    .from(sourceDocuments)
    .where(
      and(
        inArray(sourceDocuments.id, documentIds),
        eq(sourceDocuments.visibility, 'GLOBAL'),
      ),
    )
  for (const doc of documents) {
    if (
      !doc.extraction?.sections?.length ||
      !doc.checksum ||
      !doc.source_url ||
      doc.document_type === 'CHAT_ATTACHMENT'
    )
      continue
    const text = doc.extraction.sections.map((s) => s.text).join('\n')
    // Do not silently infer a complete checklist from a clipped book or excerpt.
    if (
      text.length > 80000 ||
      (doc.warnings || []).some((w) => /limit|truncat|incomplete/i.test(w))
    )
      continue
    let [chapter] = await db
      .select()
      .from(learningChapters)
      .where(
        and(
          eq(learningChapters.user_id, owner),
          eq(learningChapters.document_id, doc.id),
          eq(learningChapters.source_checksum, doc.checksum),
        ),
      )
    if (!chapter) {
      if (!cited.includes(doc.id)) continue
      const planCacheKey = 'assessment-plan:' + doc.checksum
      const cachedPlan = await options.cache?.get(planCacheKey)
      const plan =
        cachedPlan ||
        (await call('chapter_plan', { title: doc.title, text, curriculum }))
          .value
      if (!cachedPlan && plan.singleCompleteChapter)
        await options.cache?.put(planCacheKey, plan, 86400)
      if (
        !plan.singleCompleteChapter ||
        plan.topics.some((t) => !text.includes(t.sourceQuote))
      )
        continue
      await db
        .insert(learningChapters)
        .values({
          user_id: owner,
          document_id: doc.id,
          source_checksum: doc.checksum,
          plan: { ...plan, curriculum },
        })
        .onConflictDoNothing()
      ;[chapter] = await db
        .select()
        .from(learningChapters)
        .where(
          and(
            eq(learningChapters.user_id, owner),
            eq(learningChapters.document_id, doc.id),
            eq(learningChapters.source_checksum, doc.checksum),
          ),
        )
    }
    if (Object.entries(curriculum).some(([key, value]) => chapter.plan.curriculum?.[key] !== value))
      continue
    const [existing] = await db
      .select({ id: assessments.id })
      .from(assessments)
      .where(eq(assessments.chapter_id, chapter.id))
    if (existing) {
      await queueLearningExams(db, owner, turn, chapter, curriculum, examOutline)
      continue
    }
    const missingTerms = recallTerms(
      chapter.plan.topics
        .filter((t) => !chapter.progress[t.id])
        .map((t) => t.title)
        .join(' '),
    )
    const historical =
      await db.execute(sql`SELECT t.id,t.user_content,t.assistant_content,e.content
      FROM learning_episodes e JOIN chat_turns t ON t.id=e.turn_id JOIN chat_conversations c ON c.id=t.conversation_id
      WHERE e.user_id=${owner} AND c.user_id=${owner} AND e.content->>'understanding'='demonstrated'
      AND (CASE WHEN lower(e.content->>'subject') IN ('math','maths') THEN 'mathematics' ELSE lower(e.content->>'subject') END) = (CASE WHEN lower(${chapter.plan.subject}) IN ('math','maths') THEN 'mathematics' ELSE lower(${chapter.plan.subject}) END)
      ORDER BY ts_rank(to_tsvector('english',coalesce(e.content->>'lesson','') || ' ' || coalesce(e.content->>'summary','')),to_tsquery('english',${missingTerms || 'zznomissingzz'})) DESC,e.created_at DESC LIMIT ${Math.min(20, Math.max(2, Math.floor((credentials.model.contextWindow || 32768) / 3000)))}`)
    const { value: evidence } = await call('chapter_progress', {
      plan: chapter.plan,
      currentTurnId: turn.id,
      historicalSources: historical.map((h) => ({
        turnId: h.id,
        lesson: h.content.lesson,
        student: h.content.learnerQuote,
        tutor: h.content.taughtQuote,
      })),
      completedTopicIds: Object.keys(chapter.progress),
      student: turn.user_content,
      tutor: turn.assistant_content,
    })
    const added = validateEvidence(chapter.plan, evidence, turn, historical)
    chapter = await db.transaction(async (tx) => {
      const [current] = await tx
        .select()
        .from(learningChapters)
        .where(eq(learningChapters.id, chapter.id))
        .for('update')
      const progress = { ...current.progress, ...added },
        ready = chapterReady(current.plan, progress)
      const [saved] = await tx
        .update(learningChapters)
        .set({ progress, completed_at: ready ? new Date() : null })
        .where(eq(learningChapters.id, current.id))
        .returning()
      return saved
    })
    if (!chapterReady(chapter.plan, chapter.progress)) {
      await queueLearningExams(db, owner, turn, chapter, curriculum, examOutline)
      continue
    }
    // An unavailable exam model must not discard a completed chapter assessment,
    // and a failed assessment generation must not discard a compulsory exam job.
    let schedulingError
    try {
      await queueLearningExams(db, owner, turn, chapter, curriculum, examOutline)
    } catch (error) {
      schedulingError = error
    }
    const { value: paper } = await call('assessment_create', {
      plan: chapter.plan,
      text,
    })
    await db.transaction(async (tx) => {
      const [locked] = await tx
        .select()
        .from(learningChapters)
        .where(eq(learningChapters.id, chapter.id))
        .for('update')
      const saved = await createAssessment(tx, locked, turn.id, paper)
      if (saved)
        await tx.execute(
          sql`UPDATE chat_turns SET assistant_content=assistant_content || ${`\n\n**Chapter assessment ready:** ${saved.content.title}. Open **Assessments** to download the question PDF, write numbered answers on paper, and submit one scanned PDF.`} WHERE id=${turn.id}`,
        )
    })
    if (schedulingError) throw schedulingError
  }
}

export async function processAssessmentJob(
  db,
  {
    fetcher = fetch,
    signal,
    cache,
    onFailure = () => {},
    read = readOriginal,
    document = pythonDocument,
    skill = runSkill,
    transcribe = transcribePage,
  } = {},
) {
  const lease = randomUUID()
  const [job] =
    await db.execute(sql`UPDATE assessment_jobs SET status='PROCESSING',attempts=attempts+1,locked_until=now()+interval '12 minutes',lease_token=${lease}
    WHERE id=(SELECT id FROM assessment_jobs WHERE attempts<3 AND available_at<=now() AND (status='PENDING' OR (status='PROCESSING' AND locked_until<now())) ORDER BY (kind='GRADE') DESC,available_at FOR UPDATE SKIP LOCKED LIMIT 1) RETURNING *`)
  if (!job) return false
  let owner
  try {
    if (job.kind === 'TRACK') {
      const [source] = await db
        .select({ turn: chatTurns, userId: chatConversations.user_id })
        .from(chatTurns)
        .innerJoin(
          chatConversations,
          eq(chatTurns.conversation_id, chatConversations.id),
        )
        .where(eq(chatTurns.id, job.id))
      if (source?.turn.status === 'COMPLETE') {
        owner = source.userId
        await trackChapterLearning(db, owner, source.turn, {
          fetcher,
          signal,
          cache,
        })
      }
    } else {
      const [s] = await db
        .select()
        .from(assessmentSubmissions)
        .where(eq(assessmentSubmissions.id, job.id))
      if (!s || s.status === 'reviewed') {
        await db
          .update(assessmentJobs)
          .set({ status: 'DONE', locked_until: null })
          .where(
            and(
              eq(assessmentJobs.id, job.id),
              eq(assessmentJobs.lease_token, lease),
            ),
          )
        return true
      }
      const [a] = await db
        .select()
        .from(assessments)
        .where(eq(assessments.id, s.assessment_id))
      owner = a.user_id
      await ownedAssessment(db, owner, a.id)
      await db
        .update(assessmentSubmissions)
        .set({ status: 'processing', error: null })
        .where(eq(assessmentSubmissions.id, s.id))
      const scan = await document(
        'ocr',
        decryptPdf(await read(s.storage_key), owner, s.id),
        { fetcher, signal },
      )
      const credentials = await providerCredentials(db, owner)
      const previous = s.transcript_cipher
        ? JSON.parse(
            unseal(s.transcript_cipher, owner, 'assessment-ocr:' + s.id),
          ).pages
        : []
      const pages = []
      for (const page of scan.pages) {
        const cached = previous.find(
          (p) => p.page === page.page && p.engine === 'vision',
        )
        pages.push(
          cached || (await transcribe(credentials, page, { fetcher, signal })),
        )
        await db.transaction(async (tx) => {
          const [current] = await tx
            .select()
            .from(assessmentJobs)
            .where(eq(assessmentJobs.id, job.id))
            .for('update')
          if (current.lease_token !== lease || current.status !== 'PROCESSING')
            throw Error('Assessment lease expired.')
          await tx
            .update(assessmentSubmissions)
            .set({
              transcript_cipher: seal(
                JSON.stringify({ pages }),
                owner,
                'assessment-ocr:' + s.id,
              ),
            })
            .where(eq(assessmentSubmissions.id, s.id))
        })
        delete page.image
      }
      scan.pages = pages
      const transcript = scan.pages
        .map(
          (p) =>
            `PDF PAGE ${p.page} (OCR confidence ${p.confidence}):\n${p.text}`,
        )
        .join('\n\n')
      let result
      if (
        scan.pages.some((p) => p.confidence < 65) ||
        !scan.pages.some((p) => p.text.trim())
      ) {
        result = {
          needsReview: true,
          score: null,
          provisional: true,
          reason:
            'Some pages are unclear. Upload a sharper, upright scan; no score has been assigned.',
        }
      } else {
        const paper = JSON.parse(
          unseal(a.key_cipher, owner, 'assessment-key:' + a.chapter_id),
        )
        const graded = await skill('assessment_grade', {
          credentials,
          input: { paper, transcript },
          fetcher,
          signal,
        })
        result = {
          ...computeGrade(paper, graded.value, scan.pages),
          telemetry: graded.telemetry,
        }
      }
      await db.transaction(async (tx) => {
        const [current] = await tx
          .select()
          .from(assessmentJobs)
          .where(eq(assessmentJobs.id, job.id))
          .for('update')
        if (current.lease_token !== lease || current.status !== 'PROCESSING')
          return
        await tx
          .update(assessmentSubmissions)
          .set({
            status: result.needsReview ? 'needs_review' : 'reviewed',
            result,
            transcript_cipher: seal(
              JSON.stringify(scan),
              owner,
              'assessment-ocr:' + s.id,
            ),
            reviewed_at: new Date(),
            error: result.needsReview
              ? 'Some answers could not be read confidently. Please upload a clearer scan.'
              : null,
          })
          .where(eq(assessmentSubmissions.id, s.id))
      })
    }
    await db.transaction(async (tx) => {
      const updated = await tx
        .update(assessmentJobs)
        .set({ status: 'DONE', locked_until: null })
        .where(
          and(
            eq(assessmentJobs.id, job.id),
            eq(assessmentJobs.lease_token, lease),
          ),
        )
        .returning()
      if (updated.length && job.kind === 'TRACK')
        await tx.execute(
          sql`UPDATE chat_turns SET usage=jsonb_set(coalesce(usage,'{}'::jsonb),'{assessmentEvaluation}','{"status":"done"}'::jsonb) WHERE id=${job.id}`,
        )
    })
  } catch (error) {
    onFailure({ code: error.cause?.code || error.code || error.name })
    const terminal = job.attempts >= 3 || error.statusCode === 422
    await db.transaction(async (tx) => {
      const updated = await tx
        .update(assessmentJobs)
        .set({
          status: terminal ? 'FAILED' : 'PENDING',
          locked_until: null,
          available_at: new Date(Date.now() + job.attempts * 30000),
        })
        .where(
          and(
            eq(assessmentJobs.id, job.id),
            eq(assessmentJobs.lease_token, lease),
          ),
        )
        .returning()
      if (!updated.length) return
      if (job.kind === 'TRACK' && terminal)
        await tx.execute(
          sql`UPDATE chat_turns SET usage=jsonb_set(coalesce(usage,'{}'::jsonb),'{assessmentEvaluation}','{"status":"unavailable"}'::jsonb) WHERE id=${job.id}`,
        )
      if (job.kind === 'GRADE')
        await tx
          .update(assessmentSubmissions)
          .set({
            status: terminal ? 'failed' : 'queued',
            error: terminal
              ? 'The scan could not be reviewed safely. Choose a vision-capable AI model in Settings and upload a clear, unencrypted PDF with numbered answers.'
              : null,
          })
          .where(eq(assessmentSubmissions.id, job.id))
    })
  } finally {
    if (owner) await cache?.remove('spend:' + owner)
  }
  return true
}
export function startAssessmentWorker(app, db, { fetcher, cache } = {}) {
  let running,
    stopped = false
  const abort = new AbortController()
  const pump = () => {
    if (stopped || running) return
    running = (async () => {
      await db.execute(
        sql`WITH expired AS (UPDATE assessment_jobs SET status='FAILED' WHERE status='PROCESSING' AND attempts>=3 AND locked_until<now() RETURNING id,kind) UPDATE assessment_submissions SET status='failed',error='Processing was interrupted. Please resubmit your scan.' WHERE id IN (SELECT id FROM expired WHERE kind='GRADE')`,
      )
      await db.execute(
        sql`UPDATE chat_turns SET usage=jsonb_set(coalesce(usage,'{}'::jsonb),'{assessmentEvaluation}','{"status":"unavailable"}'::jsonb) WHERE id IN (SELECT id FROM assessment_jobs WHERE kind='TRACK' AND status='FAILED') AND usage->'assessmentEvaluation'->>'status'='pending'`,
      )
      await processAssessmentJob(db, {
        fetcher,
        cache,
        signal: AbortSignal.any([abort.signal, AbortSignal.timeout(660000)]),
        onFailure: ({ code }) =>
          app.log.warn({ code }, 'Assessment skill will retry.'),
      })
    })()
      .catch(() => app.log.warn('Assessment processing will retry.'))
      .finally(() => {
        running = null
      })
  }
  const timer = setInterval(pump, 3000)
  timer.unref()
  app.addHook('onReady', async () => pump())
  app.addHook('onClose', async () => {
    stopped = true
    clearInterval(timer)
    abort.abort()
    await running
  })
}
