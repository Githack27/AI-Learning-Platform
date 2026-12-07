import { z } from 'zod'

const id = z.number().int().positive().max(32767)
export { id as lookupId }
const optionalId = id.nullish()
const optionalText = (length) => z.string().trim().max(length).optional()
const year = z
  .number()
  .int()
  .min(1900)
  .max(new Date().getFullYear() + 15)
  .nullish()
const institution = {
  institution_id: z.uuid().nullish(),
  institution_name: optionalText(200),
}
const school = z
  .object({
    ...institution,
    education_board_id: id,
    school_class_id: id,
    school_group_id: optionalId,
    academic_start_year: year,
    academic_end_year: year,
  })
  .strict()
  .refine(
    (v) =>
      v.academic_start_year == null ||
      v.academic_end_year == null ||
      v.academic_end_year >= v.academic_start_year,
    {
      path: ['academic_end_year'],
      message: 'End year must be on or after start year.',
    },
  )
const college = z
  .object({
    ...institution,
    degree_type_id: id,
    field_of_study_id: id,
    current_year: z.number().int().min(1).max(10).nullish(),
    start_year: year,
    expected_end_year: year,
  })
  .strict()
  .refine(
    (v) =>
      v.start_year == null ||
      v.expected_end_year == null ||
      v.expected_end_year >= v.start_year,
    {
      path: ['expected_end_year'],
      message: 'End year must be on or after start year.',
    },
  )
const graduate = z
  .object({
    ...institution,
    highest_degree_type_id: id,
    field_of_study_id: id,
    graduation_year: z
      .number()
      .int()
      .min(1900)
      .max(new Date().getFullYear())
      .nullish(),
  })
  .strict()
const professional = z
  .object({
    industry_id: optionalId,
    job_role_id: optionalId,
    experience_range_id: optionalId,
    organization_name: optionalText(200),
    job_title: optionalText(150),
  })
  .strict()
const independent = z.object({ learning_purpose: optionalText(300) }).strict()
export const registrationSchema = z
  .object({
    account: z
      .object({
        first_name: z.string().trim().min(1, 'Enter your first name.').max(100),
        last_name: optionalText(100),
        username: z
          .string()
          .trim()
          .min(3)
          .max(30)
          .regex(
            /^[a-zA-Z0-9_]+$/,
            'Use letters, numbers and underscores only.',
          )
          .transform((v) => v.toLowerCase()),
        email: z
          .email()
          .max(254)
          .transform((v) => v.toLowerCase()),
        phone_number: z
          .string()
          .regex(
            /^(?:\+91)?[6-9]\d{9}$/,
            'Enter a valid 10-digit Indian mobile number.',
          )
          .optional()
          .or(z.literal('')),
        password: z.string().min(12, 'Use at least 12 characters.').max(128),
      })
      .strict(),
    profile: z.discriminatedUnion('learner_type_code', [
      z
        .object({ learner_type_code: z.literal('SCHOOL'), details: school })
        .strict(),
      z
        .object({ learner_type_code: z.literal('COLLEGE'), details: college })
        .strict(),
      z
        .object({ learner_type_code: z.literal('GRADUATE'), details: graduate })
        .strict(),
      z
        .object({
          learner_type_code: z.literal('PROFESSIONAL'),
          details: professional,
        })
        .strict(),
      z
        .object({
          learner_type_code: z.literal('INDEPENDENT'),
          details: independent,
        })
        .strict(),
    ]),
    preferences: z
      .object({
        preferred_language_id: optionalId,
        timezone: z.literal('Asia/Kolkata'),
        date_format: z
          .enum(['DD/MM/YYYY', 'MM/DD/YYYY', 'YYYY-MM-DD'])
          .default('DD/MM/YYYY'),
        goal_ids: z
          .array(id)
          .max(6)
          .refine((v) => new Set(v).size === v.length, 'Goals must be unique.')
          .default([]),
        subjects: z
          .array(
            z
              .object({
                subject_id: id,
                interest_level: z.number().int().min(1).max(5),
              })
              .strict(),
          )
          .max(50)
          .refine(
            (v) => new Set(v.map((s) => s.subject_id)).size === v.length,
            'Subjects must be unique.',
          )
          .default([]),
      })
      .strict(),
  })
  .strict()
export const loginSchema = z
  .object({
    identifier: z.string().trim().min(1).max(254),
    password: z.string().min(1).max(128),
    remember: z.boolean().default(false),
  })
  .strict()
export const numericQuery = z.coerce.number().int().positive().max(32767)

export function parse(schema, value) {
  const result = schema.safeParse(value)
  if (result.success) return result.data
  const error = new Error('Please check the highlighted fields.')
  error.statusCode = 400
  error.fields = Object.fromEntries(
    result.error.issues.map((issue) => [issue.path.join('.'), issue.message]),
  )
  throw error
}
export function fail(message, statusCode = 400, field) {
  const error = new Error(message)
  error.statusCode = statusCode
  if (field) error.fields = { [field]: message }
  throw error
}
