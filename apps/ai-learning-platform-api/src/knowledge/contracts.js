import { z } from 'zod'
export const resourceTypes = [
  'SYLLABUS',
  'TEXTBOOK',
  'REFERENCE_BOOK',
  'QUESTION_PAPER',
  'STUDY_MATERIAL',
  'LEARNING_RESOURCE',
  'OTHER',
]
export const criteriaSchema = z
  .object({
    country: z.literal('IN').default('IN'),
    boardCode: z.string().min(1).max(30),
    board: z.string().max(200).optional(),
    educationLevel: z.string().max(40).default('SCHOOL'),
    grade: z.string().regex(/^(?:PRE_SCHOOL|[1-9]|1[0-2])$/),
    subject: z.string().trim().max(150).default(''),
    academicYear: z
      .string()
      .regex(/^20\d{2}-\d{2}$/)
      .refine(
        (value) =>
          Number(value.slice(5)) === (Number(value.slice(0, 4)) + 1) % 100,
        'Choose a consecutive academic year.',
      ),
    language: z.string().trim().min(1).max(80).default('English'),
    resourceTypes: z
      .array(z.enum(resourceTypes))
      .min(1)
      .max(7)
      .default(['SYLLABUS', 'TEXTBOOK']),
  })
  .strict()
export const classificationSchema = z
  .object({
    documentType: z.enum(resourceTypes),
    board: z.string().nullable(),
    grade: z.string().nullable(),
    academicYear: z.string().nullable(),
    medium: z.string().nullable(),
    publisher: z.string().nullable(),
    edition: z.string().nullable(),
    nodes: z
      .array(
        z.object({
          type: z.enum([
            'SUBJECT',
            'UNIT',
            'CHAPTER',
            'TOPIC',
            'SUBTOPIC',
            'LEARNING_OUTCOME',
          ]),
          title: z.string().min(1).max(500),
          page: z.number().int().positive().nullable(),
          evidence: z.string().min(1).max(1500),
          parentIndex: z.number().int().nonnegative().nullable(),
        }),
      )
      .max(1000),
  })
  .strict()
export function validateEvidence(classification, sections) {
  const normalize = (text) => text.replace(/\s+/g, ' ').trim().toLowerCase()
  for (const [index, node] of classification.nodes.entries()) {
    if (node.parentIndex !== null && node.parentIndex >= index)
      throw new Error('Invalid chapter hierarchy.')
    const candidates =
      node.page === null
        ? sections
        : sections.filter((section) => section.page === node.page)
    if (
      !candidates.some((section) =>
        normalize(section.text).includes(normalize(node.evidence)),
      )
    )
      throw new Error(
        'Extracted structure contains unsupported source evidence.',
      )
    if (!normalize(node.evidence).includes(normalize(node.title)))
      throw new Error('Node title is not supported by its source quote.')
  }
  return classification
}
