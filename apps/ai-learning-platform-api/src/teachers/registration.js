import { z } from 'zod'
import * as t from '../db/schema.js'
import { registrationSchema, lookupId } from '../http/validation.js'
import { requireLookup } from '../lookups/require-lookup.js'

export const teacherRegistrationSchema = registrationSchema.extend({
  profile: z.strictObject({
    details: z.strictObject({
      education_board_id: lookupId,
      subject_id: lookupId,
      institution_name: z.string().trim().max(200).optional(),
    }),
  }),
  preferences: registrationSchema.shape.preferences.omit({ subjects: true }),
})

export async function validateTeacherReferences(db, details) {
  await requireLookup(
    db,
    t.educationBoards,
    details.education_board_id,
    'profile.details.education_board_id',
  )
  await requireLookup(
    db,
    t.subjects,
    details.subject_id,
    'profile.details.subject_id',
  )
}

export function saveTeacherDetails(tx, profileId, details) {
  return tx.insert(t.teacherDetails).values({
    ...details,
    learner_profile_id: profileId,
    institution_name: details.institution_name || null,
  })
}
