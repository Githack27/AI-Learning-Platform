import { eq } from 'drizzle-orm'
import * as t from '../db/schema.js'
import { fail } from '../http/validation.js'

export async function teachingDetails(db, profileId) {
  const [details] = await db
    .select({
      board: t.educationBoards.name,
      board_code: t.educationBoards.code,
      subject: t.subjects.name,
      institution: t.teacherDetails.institution_name,
    })
    .from(t.teacherDetails)
    .innerJoin(
      t.educationBoards,
      eq(t.educationBoards.id, t.teacherDetails.education_board_id),
    )
    .innerJoin(t.subjects, eq(t.subjects.id, t.teacherDetails.subject_id))
    .where(eq(t.teacherDetails.learner_profile_id, profileId))
    .limit(1)
  if (!details) fail('Your teaching profile could not be found.', 409)
  return details
}
