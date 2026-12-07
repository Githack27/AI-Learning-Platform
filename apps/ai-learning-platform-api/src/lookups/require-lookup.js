import { and, eq } from 'drizzle-orm'
import { fail } from '../http/validation.js'

export async function requireLookup(db, table, id, field) {
  if (id == null) return
  const conditions = [eq(table.id, id)]
  if (table.is_active) conditions.push(eq(table.is_active, true))
  const [row] = await db
    .select()
    .from(table)
    .where(and(...conditions))
    .limit(1)
  if (!row) fail('Choose an available option.', 400, field)
  return row
}
