import { test } from 'node:test'
import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { mkdtemp, readFile, readdir, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { PgDialect } from 'drizzle-orm/pg-core'
import { buildApp } from '../src/app.js'
import { noteStorage } from '../src/notes/storage.js'
import {
  noteInput,
  saveNote,
  getNote,
  deleteNote,
  notesContext,
} from '../src/notes/service.js'

const owner = randomUUID(),
  id = randomUUID()
const row = {
  id,
  revision: randomUUID(),
  title: 'Set membership',
  topic: 'Mathematics',
  format: 'txt',
  createdAt: new Date(),
  updatedAt: new Date(),
}
function fakeDb(reads = []) {
  const db = {
    conditions: [],
    written: null,
    async execute() {},
    transaction(fn) {
      return fn(db)
    },
    select() {
      const answer = reads.shift()
      const q = {
        from() {
          return q
        },
        where(condition) {
          db.conditions.push(condition)
          return q
        },
        orderBy() {
          return q
        },
        limit() {
          return q
        },
        then(resolve, reject) {
          return Promise.resolve(answer).then(resolve, reject)
        },
      }
      return q
    },
    insert() {
      const q = {
        values(value) {
          db.written = value
          return q
        },
        async returning() {
          return [{ ...row, ...db.written }]
        },
      }
      return q
    },
    update() {
      const q = {
        set(value) {
          db.written = value
          return q
        },
        where(condition) {
          db.conditions.push(condition)
          return q
        },
        async returning() {
          return [{ ...row, ...db.written }]
        },
      }
      return q
    },
    delete() {
      return {
        async where(condition) {
          db.conditions.push(condition)
        },
      }
    },
  }
  return db
}

test('notes default to text, preserve Markdown source and bound UTF-8 input', () => {
  assert.equal(noteInput.parse({ content: 'Notes' }).format, 'txt')
  const content =
    '# Sets\n\n**Membership**: $x \\in A$\n\n| A | B |\n|---|---|\n| 1 | 2 |\n'
  assert.equal(noteInput.parse({ content, format: 'md' }).content, content)
  for (const payload of [
    { content: 'x', filename: '../private' },
    { content: 'x', format: 'html' },
    { content: 'é'.repeat(131073) },
  ])
    assert.equal(noteInput.safeParse(payload).success, false)
})

test('note files contain the exact text, use the requested extension and isolate owners', async () => {
  const root = await mkdtemp(join(tmpdir(), 'ed-notes-'))
  const store = noteStorage(root)
  try {
    for (const format of ['txt', 'md']) {
      const note = { ...row, format, revision: randomUUID() }
      const content =
        format === 'md'
          ? '# Title\n\n**Edited** content\n'
          : 'Actual plain text ∈ Tamil தமிழ்\n'
      await store.write(owner, note, content)
      assert.equal(await store.read(owner, note), content)
      const file = join(root, owner, `${id}.${note.revision}.${format}`)
      assert.equal(await readFile(file, 'utf8'), content)
      await assert.rejects(() => store.read(randomUUID(), note), {
        code: 'ENOENT',
      })
      await store.remove(owner, note)
    }
    assert.deepEqual(await readdir(join(root, owner)), [])
    await assert.rejects(
      () => store.write('../outside', row, 'x'),
      /Invalid note storage identity/,
    )
    await assert.rejects(
      () => store.write(owner, { ...row, format: '../txt' }, 'x'),
      /Invalid note storage identity/,
    )
  } finally {
    await rm(root, { recursive: true, force: true })
  }
})

test('saving persists the title/topic and switches raw file formats without retaining the old file', async () => {
  const calls = []
  const store = {
    async write(user, note, content) {
      calls.push({ user, note, content })
    },
    async remove(user, note) {
      calls.push({ removed: note.revision })
    },
  }
  const db = fakeDb([[row]])
  const content = '# My edited notes\n**Sets**'
  const saved = await saveNote(
    db,
    owner,
    id,
    {
      title: '  My real title  ',
      topic: '  Sets  ',
      content,
      format: 'md',
      revision: row.revision,
    },
    { store },
  )
  assert.equal(saved.title, 'My real title')
  assert.equal(saved.topic, 'Sets')
  assert.equal(saved.content, content)
  assert.equal(saved.format, 'md')
  assert.notEqual(saved.revision, row.revision)
  assert.equal(calls[0].user, owner)
  assert.equal(calls[0].note.format, 'md')
  assert.deepEqual(calls[1], { removed: row.revision })
})

test('stale writes and deletes are refused before touching note files', async () => {
  const store = {
    async write() {
      assert.fail('Must not write')
    },
    async remove() {
      assert.fail('Must not remove')
    },
  }
  await assert.rejects(
    () =>
      saveNote(
        fakeDb([[row]]),
        owner,
        id,
        { title: 'Lost update', content: 'x', revision: randomUUID() },
        { store },
      ),
    { statusCode: 409 },
  )
  await assert.rejects(
    () => deleteNote(fakeDb([[row]]), owner, id, randomUUID(), { store }),
    { statusCode: 409 },
  )
  await assert.rejects(() => getNote(fakeDb([[]]), owner, id, { store }), {
    statusCode: 404,
  })
})

test('filesystem write failure cannot produce a successful save', async () => {
  const db = fakeDb([[row]])
  const store = {
    async write() {
      throw Object.assign(Error('disk'), { code: 'ENOSPC' })
    },
  }
  await assert.rejects(
    () =>
      saveNote(
        db,
        owner,
        id,
        { title: 'New title', content: 'x', revision: row.revision },
        { store },
      ),
    { statusCode: 503 },
  )
  assert.equal(db.written, null)
})

test('reading retries metadata after a concurrent file replacement', async () => {
  let calls = 0
  const newer = { ...row, revision: randomUUID(), title: 'Updated title' }
  const store = {
    async read(_user, note) {
      calls++
      if (calls === 1) throw Object.assign(Error(), { code: 'ENOENT' })
      assert.equal(note.revision, newer.revision)
      return 'Updated content'
    },
  }
  const note = await getNote(fakeDb([[row], [newer]]), owner, id, { store })
  assert.equal(note.title, 'Updated title')
  assert.equal(note.content, 'Updated content')
})

test('tutor notes context is owner-bound and includes dates and bounded relevant excerpts', async () => {
  const db = fakeDb([
    [{ count: 20 }],
    Array.from({ length: 6 }, (_, i) => ({
      ...row,
      id: randomUUID(),
      title: 'Sets ' + i,
      matches: true,
    })),
  ])
  let reads = 0
  const result = await notesContext(db, owner, {
    query: 'Did I take notes about sets?',
    store: {
      async read(user) {
        assert.equal(user, owner)
        reads++
        return 'sets '.repeat(10000)
      },
    },
  })
  assert.equal(result.total, 20)
  assert.equal(result.omitted, 14)
  assert.equal(reads, 3)
  assert.ok(result.items[0].createdAt)
  assert.equal(result.items[0].excerptOnly, true)
  assert.ok(JSON.stringify(result).length < 7000)
  const dialect = new PgDialect()
  for (const condition of db.conditions)
    assert.ok(dialect.sqlToQuery(condition).params.includes(owner))
  assert.deepEqual(await notesContext(fakeDb([[{ count: 0 }]]), owner), {
    items: [],
    total: 0,
    matched: 0,
    omitted: 0,
  })
})

test('notes API requires authentication and same-origin write protection', async () => {
  const app = buildApp({ db: fakeDb() })
  try {
    for (const url of [
      '/api/notes',
      `/api/notes/${id}`,
      `/api/notes/${id}/download`,
    ])
      assert.equal((await app.inject(url)).statusCode, 401)
    assert.equal(
      (
        await app.inject({
          method: 'PUT',
          url: `/api/notes/${id}`,
          payload: { content: 'x' },
        })
      ).statusCode,
      403,
    )
    assert.equal(
      (
        await app.inject({
          method: 'DELETE',
          url: `/api/notes/${id}`,
          payload: { revision: row.revision },
        })
      ).statusCode,
      403,
    )
  } finally {
    await app.close()
  }
})
