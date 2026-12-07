import { and, eq, sql } from 'drizzle-orm'
import * as t from '../db/schema.js'

export async function resolveInstitute(tx, institutionType, institution_name) {
  await tx.execute(
    sql`SELECT pg_advisory_xact_lock(hashtext(lower(${institution_name})),hashtext(${institutionType}))`,
  )
  const [existing] = await tx
    .select({ id: t.institutions.id })
    .from(t.institutions)
    .where(
      and(
        sql`lower(${t.institutions.name}) = lower(${institution_name})`,
        eq(t.institutions.institution_type, institutionType),
        eq(t.institutions.country_code, 'IN'),
      ),
    )
    .limit(1)
  const institution =
    existing ||
    (
      await tx
        .insert(t.institutions)
        .values({ name: institution_name, institution_type: institutionType })
        .returning({ id: t.institutions.id })
    )[0]
  return institution.id
}
