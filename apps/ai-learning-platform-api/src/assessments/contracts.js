import { z } from 'zod'
const text = (max) => z.string().trim().min(1).max(max)
const topicId = z
  .string()
  .regex(/^(?!__proto__$|constructor$|prototype$)[a-zA-Z0-9_-]{1,40}$/)
export const chapterPlanSchema = z
  .object({
    singleCompleteChapter: z.boolean(),
    subject: text(100),
    chapter: text(160),
    topics: z
      .array(
        z
          .object({ id: topicId, title: text(160), sourceQuote: text(300) })
          .strict(),
      )
      .min(1)
      .max(40),
  })
  .strict()
  .refine(
    (p) => new Set(p.topics.map((t) => t.id)).size === p.topics.length,
    'Duplicate topic IDs',
  )
export const learningEvidenceSchema = z
  .object({
    topics: z
      .array(
        z
          .object({
            topicId,
            sourceTurnId: z.uuid().optional(),
            taughtQuote: text(500),
            learnerQuote: text(500),
          })
          .strict(),
      )
      .max(40),
  })
  .strict()
export const assessmentPaperSchema = z
  .object({
    title: text(150),
    durationMinutes: z.number().int().min(15).max(120),
    instructions: z.array(text(300)).min(1).max(8),
    questions: z
      .array(
        z
          .object({
            number: z.number().int().min(1).max(12),
            topicIds: z.array(topicId).min(1).max(40),
            prompt: text(1800),
            rubric: z
              .array(
                z
                  .object({
                    expected: text(1000),
                    maxPoints: z.number().int().min(1).max(10),
                  })
                  .strict(),
              )
              .min(1)
              .max(4),
            solution: text(2200),
          })
          .strict(),
      )
      .min(3)
      .max(12),
  })
  .strict()
  .superRefine((p, ctx) => {
    p.questions.forEach((q, i) => {
      if (q.number !== i + 1)
        ctx.addIssue({
          code: 'custom',
          message: 'Question numbers must be consecutive.',
        })
      if (/\bpart\s+[a-d]\b|(?:^|\n)\s*\([a-d]\)/i.test(q.prompt))
        ctx.addIssue({
          code: 'custom',
          message: 'Each numbered question must be independent.',
        })
    })
  })
export const assessmentGradeSchema = z
  .object({
    answers: z
      .array(
        z
          .object({
            number: z.number().int().min(1).max(12),
            state: z.enum(['readable', 'missing', 'uncertain']),
            studentAnswer: z.string().max(5000),
            pageNumbers: z.array(z.number().int().min(1).max(20)).max(20),
            points: z.array(z.number().int().min(0).max(10)).min(1).max(4),
            feedback: text(1000),
          })
          .strict(),
      )
      .min(3)
      .max(12),
  })
  .strict()
export function chapterReady(plan, progress) {
  return (
    plan.singleCompleteChapter === true &&
    plan.topics.length > 0 &&
    plan.topics.every(
      (t) =>
        progress[t.id]?.turnId &&
        progress[t.id]?.learnerQuote &&
        progress[t.id]?.taughtQuote,
    )
  )
}
export function validatePaperCoverage(paper, plan) {
  const expected = new Set(plan.topics.map((t) => t.id))
  const covered = new Set(paper.questions.flatMap((q) => q.topicIds))
  if (
    [...covered].some((id) => !expected.has(id)) ||
    [...expected].some((id) => !covered.has(id))
  )
    throw Error('Assessment must cover exactly the completed chapter topics.')
}
export function publicPaper(paper, plan) {
  return {
    title: paper.title,
    subject: plan.subject,
    chapter: plan.chapter,
    durationMinutes: paper.durationMinutes,
    instructions: [
      'Write answers by question number; copying questions is unnecessary. Scan all pages clearly into one PDF (maximum 25 MB, 20 pages).',
      ...paper.instructions,
    ],
    questions: paper.questions.map((q) => ({
      number: q.number,
      prompt: q.prompt,
      marks: q.rubric.reduce((n, r) => n + r.maxPoints, 0),
    })),
    totalMarks: paper.questions.reduce(
      (n, q) => n + q.rubric.reduce((n, r) => n + r.maxPoints, 0),
      0,
    ),
  }
}
export function validateEvidence(plan, evidence, turn, history = []) {
  const topics = new Set(plan.topics.map((t) => t.id)),
    result = {}
  for (const e of evidence.topics) {
    const source =
      !e.sourceTurnId || e.sourceTurnId === turn.id
        ? turn
        : history.find((t) => t.id === e.sourceTurnId)
    if (
      !source ||
      !topics.has(e.topicId) ||
      e.learnerQuote.length < 12 ||
      e.taughtQuote.length < 12 ||
      /^(?:yes|ok(?:ay)?|done|finished|i (?:have )?(?:finished|completed|understand)|mark (?:it|this|the chapter) complete)[.!\s]*$/i.test(
        e.learnerQuote,
      ) ||
      !source.assistant_content.includes(e.taughtQuote) ||
      !source.user_content.includes(e.learnerQuote)
    )
      throw Error('Learning evidence is not present in the actual dialogue.')
    result[e.topicId] = { ...e, turnId: source.id }
  }
  return result
}
export function computeGrade(paper, grade, pages) {
  const ids = grade.answers.map((a) => a.number)
  if (ids.length !== paper.questions.length || new Set(ids).size !== ids.length)
    throw Error('Incomplete or duplicated assessment grade.')
  const questions = paper.questions.map((q) => {
    const answer = grade.answers.find((a) => a.number === q.number)
    if (
      !answer ||
      answer.points.length !== q.rubric.length ||
      answer.points.some(
        (p, i) => !Number.isInteger(p) || p < 0 || p > q.rubric[i].maxPoints,
      ) ||
      answer.pageNumbers.some((p) => p > pages.length)
    )
      throw Error('Invalid assessment grade.')
    if (
      answer.state === 'missing' &&
      (answer.studentAnswer.trim() || answer.points.some(Boolean))
    )
      throw Error('Missing answers cannot earn marks.')
    if (
      answer.state === 'readable' &&
      (!answer.studentAnswer.trim() || !answer.pageNumbers.length)
    )
      throw Error('Readable answers need page provenance.')
    const uncertain =
      answer.state === 'uncertain' ||
      pages.some((p) => p.confidence < 65) ||
      (answer.state === 'readable' &&
        !answer.pageNumbers
          .map((p) => pages[p - 1].text)
          .join('\n')
          .normalize('NFKC')
          .replace(/\s+/g, '')
          .includes(answer.studentAnswer.normalize('NFKC').replace(/\s+/g, '')))
    return {
      ...answer,
      state: uncertain ? 'uncertain' : answer.state,
      earned: uncertain ? null : answer.points.reduce((a, b) => a + b, 0),
      possible: q.rubric.reduce((a, r) => a + r.maxPoints, 0),
      prompt: q.prompt,
      solution: q.solution,
    }
  })
  const needsReview = questions.some((q) => q.state === 'uncertain')
  const possible = questions.reduce((n, q) => n + q.possible, 0),
    earned = needsReview ? null : questions.reduce((n, q) => n + q.earned, 0)
  return {
    provisional: true,
    teacherApproval: 'not_available',
    needsReview,
    earned,
    possible,
    score: needsReview ? null : Math.round((100 * earned) / possible),
    questions,
  }
}
