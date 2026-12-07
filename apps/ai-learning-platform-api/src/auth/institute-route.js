import { eq } from 'drizzle-orm'
import { z } from 'zod'
import * as t from '../db/schema.js'
import { authenticatedUser } from './routes.js'
import { readProfile } from './profile.js'
import { resolveInstitute } from './institutes.js'
import { parse, fail } from '../http/validation.js'

export function registerInstituteRoute(app, db) {
  app.patch('/api/profile/institute', async (request) => {
    const user = await authenticatedUser(db, request)
    const { name } = parse(
      z.strictObject({ name: z.string().trim().max(200) }),
      request.body,
    )
    return db.transaction(async (tx) => {
      const [profile] = await tx
        .select({ id: t.learnerProfiles.id, type: t.learnerTypes.code })
        .from(t.learnerProfiles)
        .leftJoin(
          t.learnerTypes,
          eq(t.learnerProfiles.learner_type_id, t.learnerTypes.id),
        )
        .where(eq(t.learnerProfiles.user_id, user.id))
        .for('update', { of: t.learnerProfiles })
      if (!profile) fail('Profile not found.', 404)
      if (user.role_code === 'TEACHER') {
        await tx
          .update(t.teacherDetails)
          .set({ institution_name: name || null })
          .where(eq(t.teacherDetails.learner_profile_id, profile.id))
      } else {
        if (!['SCHOOL', 'COLLEGE'].includes(profile.type))
          fail(
            'An institute is available for enrolled school and college students.',
            400,
          )
        const table =
          profile.type === 'SCHOOL' ? t.schoolDetails : t.collegeDetails
        const institution_id = name
          ? await resolveInstitute(tx, profile.type, name)
          : null
        await tx
          .update(table)
          .set({ institution_id })
          .where(eq(table.learner_profile_id, profile.id))
      }
      return readProfile(tx, user)
    })
  })
}
