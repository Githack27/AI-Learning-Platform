import { sql } from 'drizzle-orm'
import { z } from 'zod'

export const outlineSchema = z
  .object({
    complete: z.boolean(),
    chapters: z
      .array(
        z
          .object({
            title: z.string().trim().min(1).max(180),
            quote: z.string().min(1).max(450),
          })
          .strict(),
      )
      .max(160),
  })
  .strict()

const normalizeTitle = (s) =>
  s
    .normalize('NFKC')
    .toLowerCase()
    .replace(/^\s*(?:chapter\s+)?\d+(?:\.\d+)*[\s:.\-–]+/u, '')
    .replace(/[^\p{L}\p{M}\p{N}]+/gu, ' ')
    .trim()

// Some publishers supply a complete book as a single PDF. In that case the
// chapter denominator can come from a separate, approved subject syllabus.
export async function syllabusCoverage(
  db,
  owner,
  scope,
  curriculum,
  { call, cache, contextWindow },
) {
  const sources =
    await db.execute(sql`SELECT DISTINCT d.id,d.checksum FROM learning_resources r
    LEFT JOIN resource_files f ON f.resource_id=r.id
    JOIN source_documents d ON d.id=coalesce(f.document_id,r.source_document_id)
    WHERE r.visibility='GLOBAL' AND r.status='APPROVED' AND r.resource_type='SYLLABUS'
      AND r.board_code=${scope.boardCode} AND r.grade=${scope.gradeNumber} AND r.academic_year IN ('ANY',${scope.year})
      AND lower(r.language_code) IN ('any',${scope.language}) AND (r.subject IS NULL OR lower(r.subject)=lower(${scope.subject}))
      AND d.visibility='GLOBAL' AND d.checksum IS NOT NULL AND d.extraction IS NOT NULL
      AND d.warnings='[]'::jsonb ORDER BY d.id LIMIT 3`)
  for (const source of sources) {
    const key =
      'exam-outline:' +
      owner +
      ':' +
      source.checksum +
      ':' +
      JSON.stringify(scope)
    let titles = await cache?.get(key)
    if (!titles) {
      const limit = Math.min(
        80000,
        Math.max(0, ((contextWindow || 32768) - 5000) * 2),
      )
      const [doc] =
        await db.execute(sql`SELECT parts.body FROM source_documents d
        CROSS JOIN LATERAL (SELECT string_agg(s->>'text',chr(10) ORDER BY pos) AS body
          FROM jsonb_array_elements(d.extraction->'sections') WITH ORDINALITY a(s,pos)) parts
        WHERE d.id=${source.id} AND d.checksum=${source.checksum} AND length(parts.body) BETWEEN 40 AND ${limit}`)
      if (!doc) continue
      const { value } = await call('exam_outline', { ...scope, text: doc.body })
      const exact =
        value.complete &&
        value.chapters.length > 0 &&
        value.chapters.every(
          (c) => doc.body.includes(c.quote) && c.quote.includes(c.title),
        )
      titles = exact ? value.chapters.map((c) => normalizeTitle(c.title)) : []
      if (titles.some((t) => !t) || new Set(titles).size !== titles.length)
        titles = []
      await cache?.put(key, titles, 86400)
    }
    if (!titles.length) continue
    const verified = await db.execute(sql`SELECT lc.plan->>'chapter' AS chapter,
      (SELECT jsonb_agg(t->>'title') FROM jsonb_array_elements(lc.plan->'topics') t) AS topics
      FROM learning_chapters lc JOIN source_documents d ON d.id=lc.document_id AND d.checksum=lc.source_checksum
      WHERE lc.user_id=${owner} AND lc.completed_at IS NOT NULL AND d.visibility='GLOBAL'
      AND lc.plan->'curriculum'=${JSON.stringify(curriculum)}::jsonb AND lower(lc.plan->>'subject')=lower(${scope.subject})`)
    const byTitle = new Map(verified.map((c) => [normalizeTitle(c.chapter), c]))
    return {
      total: titles.length,
      completed: titles.map((t) => byTitle.get(t)).filter(Boolean),
    }
  }
  return null
}
