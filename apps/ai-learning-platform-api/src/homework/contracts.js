import { z } from 'zod'
const text = (max) => z.string().trim().min(1).max(max)
const id = z.string().regex(/^[a-zA-Z0-9_-]{1,30}$/)
const question = z
  .object({
    id,
    type: z.enum(['reasoning', 'short_answer', 'multiple_choice']),
    prompt: text(1800),
    rubricPoints: z.array(text(200)).min(1).max(4),
    hint: z.string().max(350),
    options: z.array(z.object({ id, label: text(250) }).strict()).max(5),
  })
  .strict()
const key = z
  .object({
    questionId: id,
    answerType: z.enum(['exact', 'written', 'choice']),
    acceptedAnswers: z.array(text(500)).max(12),
    correctOption: id.nullable(),
    rubric: z
      .array(
        z
          .object({
            expected: text(1000),
            maxPoints: z.number().int().min(1).max(20),
          })
          .strict(),
      )
      .min(1)
      .max(4),
    solution: text(1800),
  })
  .strict()
export const assignmentSchema = z
  .object({
    title: text(150),
    subject: text(100),
    chapter: text(160),
    assignedContext: text(500),
    estimatedMinutes: z.number().int().min(3).max(30),
    instructions: z.string().max(600),
    questions: z.array(question).min(1).max(4),
    answerKey: z.object({ questions: z.array(key).min(1).max(4) }).strict(),
  })
  .strict()
  .superRefine((task, ctx) => {
    const ids = new Set(task.questions.map((q) => q.id)),
      keys = new Set(task.answerKey.questions.map((k) => k.questionId))
    const invalid = (message) => ctx.addIssue({ code: 'custom', message })
    if (
      ids.size !== task.questions.length ||
      keys.size !== ids.size ||
      task.answerKey.questions.length !== ids.size ||
      [...keys].some((k) => !ids.has(k))
    )
      invalid('Every question needs one unique matching answer key.')
    for (const q of task.questions) {
      const k = task.answerKey.questions.find((k) => k.questionId === q.id)
      if (!k) continue
      if (/\bpart\s+[a-d]\b|(?:^|\n)\s*\([a-d]\)/i.test(q.prompt))
        invalid('Split each part into a separate question.')
      if (q.rubricPoints.length !== k.rubric.length)
        invalid('Each question needs matching rubric targets.')
      if (q.type === 'multiple_choice') {
        if (
          k.answerType !== 'choice' ||
          q.options.length < 2 ||
          new Set(q.options.map((o) => o.id)).size !== q.options.length ||
          !q.options.some((o) => o.id === k.correctOption) ||
          k.rubric.length !== 1
        )
          invalid('Invalid multiple-choice question or key.')
      } else {
        if (
          q.options.length ||
          k.correctOption !== null ||
          k.answerType !== (q.type === 'reasoning' ? 'written' : 'exact')
        )
          invalid('Answer input must match question type.')
        if (
          q.type === 'short_answer' &&
          (!k.acceptedAnswers.length || k.rubric.length !== 1)
        )
          invalid('Short answers need aliases and one criterion.')
      }
    }
  })
export const decisionSchema = z.discriminatedUnion('assign', [
  z.object({ assign: z.literal(false) }).strict(),
  z.object({ assign: z.literal(true), task: assignmentSchema }).strict(),
])
export const answerSchema = z
  .object({
    questionId: id,
    text: z.string().max(4000),
    selectedOption: z.string().max(30).nullable(),
  })
  .strict()
const confidence = z.enum(['clear', 'review', 'unsure']).nullable()
const responses = z
  .object({ answers: z.array(answerSchema).max(6), confidence })
  .strict()
const legacyResponse = z
  .object({
    draftText: z.string().max(8000),
    selectedOption: z.string().max(30).nullable(),
    confidence,
  })
  .strict()
export const responseSchema = z.union([responses, legacyResponse])
const version = { version: z.number().int().nonnegative() }
export const submissionSchema = z.union([
  responses.extend({ ...version, requestId: z.uuid() }).strict(),
  legacyResponse.extend({ ...version, requestId: z.uuid() }).strict(),
])
export const draftSchema = z.union([
  responses.extend(version).strict(),
  legacyResponse.extend(version).strict(),
])
