import { z } from 'zod'
import { createHash } from 'node:crypto'
const text = (max) => z.string().trim().min(1).max(max)
export const lessonCaptureSchema = z
  .object({
    lessons: z
      .array(
        z
          .object({
            turnId: z.uuid(),
            subject: text(100),
            chapter: z.string().max(160),
            lesson: text(180),
            summary: text(350),
            taughtQuote: text(400),
            learnerQuote: z.string().max(400),
            understanding: z.enum(['discussed', 'demonstrated']),
          })
          .strict(),
      )
      .max(24),
  })
  .strict()
export const normalizedTopic = (value) =>
  value
    .normalize('NFKC')
    .toLowerCase()
    .replace(/[^\p{L}\p{M}\p{N}]+/gu, ' ')
    .trim()
export function redactRecall(value) {
  return String(value || '')
    .replace(/\b(?:sk-|gsk_|AIza)[a-zA-Z0-9_-]{15,}/g, '[credential redacted]')
    .replace(/\bBearer\s+[a-zA-Z0-9._~+/-]{8,}/gi, 'Bearer [redacted]')
    .replace(
      /\b(?:password|api[_ -]?key|access[_ -]?token|secret)\s*[:=]\s*[^\n]+/gi,
      '[credential redacted]',
    )
}
export function validatedLessons(capture, turns) {
  return capture.lessons.map((lesson) => {
    const source = turns.find((t) => t.id === lesson.turnId)
    if (
      !source ||
      !source.assistant_content.includes(lesson.taughtQuote) ||
      lesson.taughtQuote.length < 12 ||
      (lesson.understanding === 'demonstrated' &&
        (lesson.learnerQuote.length < 12 ||
          !source.user_content.includes(lesson.learnerQuote) ||
          /^(?:yes|ok(?:ay)?|done|i understand)[.!\s]*$/i.test(
            lesson.learnerQuote,
          )))
    )
      throw Error('Lesson evidence is not present in the original dialogue.')
    if (
      redactRecall(lesson.taughtQuote) !== lesson.taughtQuote ||
      redactRecall(lesson.learnerQuote) !== lesson.learnerQuote
    )
      throw Error('Credentials cannot become learning memory.')
    return {
      turn_id: source.id,
      topic_key: createHash('sha256')
        .update(
          [lesson.subject, lesson.chapter, lesson.lesson]
            .map(normalizedTopic)
            .join('|'),
        )
        .digest('hex'),
      content: {
        ...lesson,
        scope: source.usage?.learnerScope || null,
        learnerQuote:
          lesson.understanding === 'demonstrated' ? lesson.learnerQuote : '',
      },
    }
  })
}
