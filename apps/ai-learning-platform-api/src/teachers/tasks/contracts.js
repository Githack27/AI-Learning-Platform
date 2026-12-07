import { z } from 'zod'

export const taskContent = z.strictObject({
  title: z.string().trim().min(1).max(150),
  instructions: z.string().trim().min(1).max(8000),
})
export const maxMarks = z.number().int().min(1).max(32767)
export const taskDraft = taskContent.extend({
  max_marks: maxMarks.optional(),
  standard_id: z.number().int().min(1).max(32767).nullable(),
  due_at: z.iso.datetime().nullable(),
})
export const version = z.number().int().positive()
export const createDraft = taskDraft.extend({ id: z.uuid(), max_marks: maxMarks.default(100) })
export const updateDraft = taskDraft.extend({ version })
export const publication = z.strictObject({
  version,
  institute: z.string().trim().max(200),
})
export const answer = z.strictObject({
  answer: z.string().trim().min(1).max(12000),
})
export const review = z.strictObject({
  score: z.number().int().min(0).max(32767),
  feedback: z.string().trim().max(4000).nullish().transform(value => value || null),
})
export const paging = z.strictObject({
  page: z.coerce.number().int().min(1).max(100000).default(1),
})
