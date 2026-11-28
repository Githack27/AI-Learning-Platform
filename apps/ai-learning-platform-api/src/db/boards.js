import { eq, or } from 'drizzle-orm'
import { educationBoards } from './schema.js'

export const boardQuery = `SELECT DISTINCT ?board ?boardLabel ?shortName WHERE {
  ?board wdt:P17 wd:Q668 .
  { ?board wdt:P31/wdt:P279* wd:Q16748868 . }
  UNION
  { ?board wdt:P31/wdt:P279* wd:Q15221623 . }
  OPTIONAL { ?board wdt:P1813 ?shortName . FILTER(LANG(?shortName) = "en" || LANG(?shortName) = "") }
  SERVICE wikibase:label { bd:serviceParam wikibase:language "en". }
} ORDER BY ?boardLabel`

export async function syncBoards(db, fetcher = fetch) {
  const url = new URL('https://query.wikidata.org/sparql')
  url.searchParams.set('query', boardQuery)
  url.searchParams.set('format', 'json')
  const response = await fetcher(url, {
    headers: {
      Accept: 'application/sparql-results+json',
      'User-Agent':
        'AI-Learning-Platform/1.0 (education-board-catalog; Wikidata)',
    },
    signal: AbortSignal.timeout(20000),
  })
  if (!response.ok)
    throw new Error(
      `Wikidata returned HTTP ${response.status}. Existing boards are retained.`,
    )
  const data = await response.json()
  if (!Array.isArray(data.results?.bindings))
    throw new Error(
      'Unexpected Wikidata response. Existing boards are retained.',
    )
  const boards = new Map()
  for (const item of data.results.bindings) {
    const id = item.board?.value?.split('/').pop()
    const name = item.boardLabel?.value?.trim()
    if (/^Q\d+$/.test(id || '') && name && name !== id) {
      boards.set(id, {
        wikidata_id: id,
        name: name.slice(0, 200),
        short_name: item.shortName?.value?.slice(0, 80) || null,
      })
    }
  }
  if (!boards.size)
    throw new Error(
      'Wikidata returned no labelled Indian boards. Existing boards are retained.',
    )
  await db.transaction(async (tx) => {
    for (const [id, board] of boards) {
      const [existing] = await tx
        .select()
        .from(educationBoards)
        .where(
          or(
            eq(educationBoards.wikidata_id, id),
            eq(educationBoards.name, board.name),
          ),
        )
        .limit(1)
      if (existing) {
        await tx
          .update(educationBoards)
          .set({ ...board, synced_at: new Date() })
          .where(eq(educationBoards.id, existing.id))
      } else {
        await tx
          .insert(educationBoards)
          .values({
            ...board,
            code: id,
            country_code: 'IN',
            synced_at: new Date(),
          })
          .onConflictDoNothing()
      }
    }
  })
  return boards.size
}
