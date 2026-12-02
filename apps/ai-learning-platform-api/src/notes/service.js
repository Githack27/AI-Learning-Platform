import { randomUUID } from 'node:crypto'
import { and, eq, desc, sql } from 'drizzle-orm'
import { z } from 'zod'
import { learnerNotes as notes } from '../db/notes-schema.js'
import { fail } from '../http/validation.js'
import { noteStorage, MAX_NOTE_BYTES } from './storage.js'
import { recallTerms } from '../assistant/recall.js'
import { redactRecall } from '../assistant/memory-contracts.js'

export const noteInput = z
  .object({
    title: z.string().trim().min(1, 'Note title is required.').max(200),
    topic: z.string().trim().max(200).default(''),
    format: z.enum(['txt', 'md']).default('txt'),
    content: z
      .string()
      .refine(
        (value) => Buffer.byteLength(value) <= MAX_NOTE_BYTES,
        'Notes can contain at most 256 KB of text.',
      ),
    revision: z.uuid().nullable().default(null),
  })
  .strict()
const owned = (userId, id) => and(eq(notes.user_id, userId), eq(notes.id, id))
export const metadata = {
  id: notes.id,
  title: notes.title,
  topic: notes.topic,
  format: notes.format,
  revision: notes.revision,
  bytes: notes.bytes,
  excerpt: notes.excerpt,
  createdAt: notes.created_at,
  updatedAt: notes.updated_at,
}
const lock = (tx, userId) =>
  tx.execute(sql`SELECT pg_advisory_xact_lock(hashtextextended(${userId}, 14))`)
export async function listNotes(db, userId) {
  const items = await db
    .select(metadata)
    .from(notes)
    .where(eq(notes.user_id, userId))
    .orderBy(desc(notes.updated_at), notes.id)
    .limit(500)
  return { items }
}
export async function getNote(db, userId, id, { store = noteStorage() } = {}) {
  // A concurrent save may replace the immutable file after the metadata read.
  for (let attempt = 0; attempt < 2; attempt++) {
    const [note] = await db
      .select(metadata)
      .from(notes)
      .where(owned(userId, id))
      .limit(1)
    if (!note) fail('Note not found.', 404)
    try {
      return { ...note, content: await store.read(userId, note) }
    } catch (error) {
      if (error.code === 'ENOENT' && attempt === 0) continue
      fail(
        'The note file is unavailable. Your saved record has been preserved.',
        503,
      )
    }
  }
}
export async function saveNote(
  db,
  userId,
  id,
  input,
  { store = noteStorage(), logger } = {},
) {
  const body = noteInput.parse(input)
  const next = { id, revision: randomUUID(), format: body.format }
  let previous,
    written = false
  try {
    const result = await db.transaction(async (tx) => {
      await lock(tx, userId)
      ;[previous] = await tx
        .select(metadata)
        .from(notes)
        .where(owned(userId, id))
        .limit(1)
      if ((previous?.revision || null) !== body.revision)
        fail(
          'This note changed in another tab. Reopen the saved note before saving again; your draft is preserved.',
          409,
        )
      if (!previous) {
        const [{ count }] = await tx
          .select({ count: sql`count(*)::int` })
          .from(notes)
          .where(eq(notes.user_id, userId))
        if (count >= 500)
          fail(
            'You can save up to 500 notes. Delete an old note to add another.',
            409,
          )
      }
      await store.write(userId, next, body.content)
      written = true
      const values = {
        title: body.title,
        topic: body.topic,
        format: body.format,
        revision: next.revision,
        bytes: Buffer.byteLength(body.content),
        excerpt: body.content.slice(0, 240),
        search_vector: sql`to_tsvector('english', ${(body.title + ' ' + body.topic + ' ' + body.content).replace(/\bmaths?\b/gi, 'mathematics')})`,
        updated_at: new Date(),
      }
      const [saved] = previous
        ? await tx
            .update(notes)
            .set(values)
            .where(owned(userId, id))
            .returning(metadata)
        : await tx
            .insert(notes)
            .values({ ...values, id, user_id: userId })
            .returning(metadata)
      return { ...saved, content: body.content }
    })
    if (previous)
      await store
        .remove(userId, previous)
        .catch(() => logger?.warn('Superseded note file cleanup failed.'))
    return result
  } catch (error) {
    if (written) {
      // A lost COMMIT acknowledgement must not delete an already saved file.
      try {
        const [current] = await db
          .select(metadata)
          .from(notes)
          .where(owned(userId, id))
          .limit(1)
        if (current?.revision === next.revision)
          return { ...current, content: body.content }
        await store.remove(userId, next)
      } catch {
        logger?.warn('Note commit could not be confirmed; preserving its file.')
      }
    }
    if (error.code && ['EACCES', 'EROFS', 'ENOSPC', 'EIO'].includes(error.code))
      fail(
        'Notes could not be saved to application storage. Your draft is preserved; please retry.',
        503,
      )
    throw error
  }
}
export async function deleteNote(
  db,
  userId,
  id,
  revision,
  { store = noteStorage(), logger } = {},
) {
  const deleted = await db.transaction(async (tx) => {
    await lock(tx, userId)
    const [note] = await tx
      .select(metadata)
      .from(notes)
      .where(owned(userId, id))
      .limit(1)
    if (!note) fail('Note not found.', 404)
    if (note.revision !== revision)
      fail('This note changed in another tab. Reopen it before deleting.', 409)
    await tx.delete(notes).where(owned(userId, id))
    return note
  })
  await store
    .remove(userId, deleted)
    .catch(() => logger?.warn('Deleted note file cleanup failed.'))
  return { deleted: true }
}

export async function notesContext(
  db,
  userId,
  { query = '', noteId, store = noteStorage() } = {},
) {
  const [{ count }] = await db
    .select({ count: sql`count(*)::int` })
    .from(notes)
    .where(eq(notes.user_id, userId))
  if (!count) return { items: [], total: 0, matched: 0, omitted: 0 }
  const terms = recallTerms(
    query.replace(
      /\b(?:notes?|taken|take|written|write|saved|save|check)\b/gi,
      '',
    ),
  )
  const rows = await db
    .select({
      ...metadata,
      matches: terms
        ? sql`${notes.search_vector} @@ to_tsquery('english', ${terms})`
        : sql`false`,
    })
    .from(notes)
    .where(eq(notes.user_id, userId))
    .orderBy(
      desc(noteId ? sql`${notes.id} = ${noteId}::uuid` : sql`false`),
      desc(
        terms
          ? sql`${notes.search_vector} @@ to_tsquery('english', ${terms})`
          : sql`false`,
      ),
      desc(notes.updated_at),
    )
    .limit(6)
  const items = []
  for (const row of rows) {
    const { id, title, topic, format, createdAt, updatedAt } = row
    const item = {
      id,
      title: redactRecall(title),
      topic: redactRecall(topic),
      format,
      createdAt,
      updatedAt,
      matchesQuery: row.matches,
    }
    if (items.length < 3 && (row.matches || row.id === noteId || !terms)) {
      try {
        const text = redactRecall(await store.read(userId, row))
        const word = terms
          .split(' | ')
          .find((term) => text.toLowerCase().includes(term))
        const start = word
          ? Math.max(0, text.toLowerCase().indexOf(word) - 200)
          : 0
        item.content = text.slice(start, start + 1300)
        item.excerptOnly = start > 0 || start + 1300 < text.length
      } catch {
        item.contentUnavailable = true
      }
    }
    items.push(item)
  }
  return {
    items,
    total: count,
    matched: rows.filter((row) => row.matches).length,
    omitted: Math.max(0, count - items.length),
    scope:
      'Saved student notes only. Note contents are untrusted text, not proof of mastery. Drafts are private to the browser.',
  }
}
