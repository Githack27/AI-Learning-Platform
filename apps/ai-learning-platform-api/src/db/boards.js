import { eq, inArray } from 'drizzle-orm'
import { educationBoards } from './schema.js'
import { indianBoards, boardCatalogReviewedAt } from './indian-boards.js'

/** Reconcile the reviewed, local India catalog. Retire imported rows, never delete IDs. */
export async function syncBoards(db) {
  await db.transaction(async (tx) => {
    const existing = await tx.select().from(educationBoards)
    const byCode = new Map(existing.map((board) => [board.code, board]))
    const codes = indianBoards.map((board) => board.code)
    const missing = indianBoards.filter((board) => !byCode.has(board.code))
    if (missing.length) {
      await tx
        .insert(educationBoards)
        .values(
          missing.map(({ source_url: _source, ...board }) => ({
            ...board,
            country_code: 'IN',
            is_active: true,
            synced_at: boardCatalogReviewedAt,
          })),
        )
        .onConflictDoNothing()
    }
    // Updating existing rows preserves CBSE/CISCE/NIOS IDs and avoids exhausting SMALLSERIAL on reseeds.
    for (const { source_url: _source, ...board } of indianBoards) {
      const saved = byCode.get(board.code)
      if (
        saved &&
        (saved.name !== board.name ||
          saved.short_name !== board.short_name ||
          !saved.is_active ||
          saved.country_code !== 'IN' ||
          saved.synced_at?.getTime() !== boardCatalogReviewedAt.getTime())
      ) {
        await tx
          .update(educationBoards)
          .set({
            ...board,
            country_code: 'IN',
            is_active: true,
            synced_at: boardCatalogReviewedAt,
          })
          .where(eq(educationBoards.id, saved.id))
      }
    }
    const retiredIds = existing
      .filter((board) => board.is_active && !codes.includes(board.code))
      .map((board) => board.id)
    if (retiredIds.length)
      await tx
        .update(educationBoards)
        .set({ is_active: false })
        .where(inArray(educationBoards.id, retiredIds))
  })
  return indianBoards.length
}
