import { test } from 'node:test'
import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { fileURLToPath } from 'node:url'
import { eq } from 'drizzle-orm'
import { migrate } from 'drizzle-orm/postgres-js/migrator'
import {
  parseNcertCatalogue,
  ncertLanguage,
  zipCatalogue,
  resolveNcert,
  publisherReader,
  resolvePublisher,
} from '../src/knowledge/publishers.js'
import {
  textbookKey,
  ensureTextbookCatalog,
  resolveTextbookCatalog,
} from '../src/knowledge/textbooks.js'
import { connectDatabase } from '../src/db/client.js'
import { seedDatabase } from '../src/db/seed.js'
import { buildApp } from '../src/app.js'
import { newToken, tokenHash, sessionCookie } from '../src/auth/security.js'
import * as t from '../src/db/schema.js'
import * as k from '../src/db/knowledge-schema.js'
const criteria = {
  country: 'IN',
  boardCode: 'CBSE',
  board: 'Central Board',
  grade: '11',
  academicYear: '2026-27',
  language: 'English',
  resourceTypes: ['SYLLABUS', 'TEXTBOOK'],
  subject: 'Physics',
}
const html = `<script>
globalThis.publisherScriptExecuted = true;
if((document.test.tclass.value==11)&&(document.test.tsubject.options[sind].text=="Physics")){
document.test.tbook.options[1].text="Physics Part I";
document.test.tbook.options[1].value="textbook.php?keph1=0-7";
document.test.tbook.options[2].text="Hindi Physics";
document.test.tbook.options[2].value="textbook.php?khph1=0-7";
// document.test.tbook.options[3].text="Commented book";
// document.test.tbook.options[3].value="textbook.php?fake1=0-99";
}
</script>`
function directory(names) {
  const records = names.map((name) => {
    const bytes = Buffer.from(name),
      header = Buffer.alloc(46)
    header.writeUInt32LE(0x02014b50)
    header.writeUInt16LE(bytes.length, 28)
    return Buffer.concat([header, bytes])
  })
  const body = Buffer.concat(records),
    end = Buffer.alloc(22)
  end.writeUInt32LE(0x06054b50)
  end.writeUInt16LE(names.length, 10)
  end.writeUInt32LE(body.length, 12)
  return Buffer.concat([body, end])
}
test('publisher catalogue parser reads all literal class/subject choices without executing scripts or comments', () => {
  const books = parseNcertCatalogue(html)
  assert.equal(books.length, 2)
  assert.equal(books[0].grade, 11)
  assert.equal(books[0].subject, 'Physics')
  assert.deepEqual(
    new Set(books.map(ncertLanguage)),
    new Set(['English', 'Hindi']),
  )
  assert.equal(globalThis.publisherScriptExecuted, undefined)
})
test('archive metadata parsing reads real filenames and rejects traversal and truncated directories', () => {
  const bytes = directory([
    'keph1dd/keph101.pdf',
    'keph1dd/keph107.pdf',
    '../secret.pdf',
  ])
  assert.deepEqual(zipCatalogue(bytes, bytes.length), [
    'keph1dd/keph101.pdf',
    'keph1dd/keph107.pdf',
  ])
  assert.throws(
    () => zipCatalogue(bytes.subarray(0, 20), bytes.length),
    /directory/,
  )
})
test('catalogue identity is centralized by curriculum and is independent of user, subject and search order', () => {
  assert.equal(
    textbookKey(criteria),
    textbookKey({
      ...criteria,
      subject: 'Chemistry',
      board: 'Display label',
      language: ' english ',
      resourceTypes: ['TEXTBOOK'],
      userId: randomUUID(),
    }),
  )
  assert.notEqual(
    textbookKey(criteria),
    textbookKey({ ...criteria, grade: '12' }),
  )
  assert.notEqual(
    textbookKey(criteria),
    textbookKey({ ...criteria, academicYear: '2027-28' }),
  )
  assert.notEqual(
    textbookKey(criteria),
    textbookKey({ ...criteria, language: 'Hindi' }),
  )
})
test('resolver follows publisher book choices to verified PDF chapters and ZIP links, rejecting HTML download fallbacks', async () => {
  const source = {
      source_url: 'https://ncert.nic.in/textbook.php',
      allowed_hosts: ['ncert.nic.in'],
    },
    tail = directory(['keph1dd/keph101.pdf', 'keph1dd/keph107.pdf']),
    books = [],
    seen = []
  const fetcher = async (url, options) => {
    seen.push([url, options])
    if (url.endsWith('/robots.txt'))
      return { url, mime: 'text/html', bytes: Buffer.from('<html>Home</html>') }
    if (url.endsWith('textbook.php'))
      return { url, mime: 'text/html', bytes: Buffer.from(html) }
    if (url.endsWith('.pdf'))
      return { url, mime: 'application/pdf', bytes: Buffer.from('%PDF-1.7') }
    if (options.range.startsWith('bytes=-'))
      return {
        url,
        mime: 'application/zip',
        bytes: tail,
        contentRange: `bytes 0-${tail.length - 1}/${tail.length}`,
      }
    return {
      url,
      mime: 'application/zip',
      bytes: Buffer.from([0x50, 0x4b, 0x03, 0x04]),
    }
  }
  const result = await resolveNcert(source, criteria, {
    fetcher,
    onBook: async (book) => books.push(book),
  })
  assert.equal(result.resolved, 1)
  assert.equal(books[0].metadata.chapters.length, 2)
  assert.equal(books[0].url, 'https://ncert.nic.in/textbook/pdf/keph101.pdf')
  assert.ok(books[0].metadata.downloadUrl.endsWith('keph1dd.zip'))
  assert.ok(seen.every(([url]) => url.startsWith('https://ncert.nic.in/')))
  await assert.rejects(
    resolveNcert(source, criteria, {
      fetcher: async (url, options) =>
        url.endsWith('.pdf')
          ? { url, mime: 'text/html', bytes: Buffer.from('not a PDF') }
          : fetcher(url, options),
    }),
    /no verifiable/,
  )
})
test('publisher navigation respects robots, limits hosts and follows class/medium links on ordinary catalogues', async () => {
  const source = {
    source_url: 'https://publisher.example/',
    allowed_hosts: ['publisher.example'],
  }
  let calls = 0
  const blocked = publisherReader(source, async (url) => {
    calls++
    return {
      url,
      mime: 'text/plain',
      bytes: Buffer.from('User-agent: *\nDisallow: /secret'),
    }
  })
  await assert.rejects(blocked('https://evil.example/private'), /approved/)
  await assert.rejects(blocked('https://publisher.example/secret'), /robots/)
  assert.equal(calls, 2)
  const books = []
  const result = await resolvePublisher(source, criteria, {
    onBook: async (book) => books.push(book),
    fetcher: async (url) => ({
      url,
      mime: url.endsWith('.pdf') ? 'application/pdf' : 'text/html',
      bytes: Buffer.from(
        url.endsWith('/robots.txt')
          ? '<html>Home</html>'
          : url.endsWith('.pdf')
            ? '%PDF-1.7'
            : url.endsWith('/class-11')
              ? '<h1>Class XI English textbooks</h1><a href="physics.pdf">Physics textbook</a><a href="https://evil.example/malware.pdf">Unsafe</a>'
              : '<a href="class-11">Class XI English textbooks</a>',
      ),
    }),
  })
  assert.equal(result.resolved, 1)
  assert.equal(books[0].url, 'https://publisher.example/physics.pdf')
})
test('textbook jobs and verified references are reused across accounts and failed refreshes preserve the library', async () => {
  const url = process.env.TEST_DATABASE_URL
  assert.ok(url && new URL(url).pathname.endsWith('_test'))
  const { db, client } = connectDatabase(url)
  try {
    await migrate(db, {
      migrationsFolder: fileURLToPath(new URL('../drizzle', import.meta.url)),
    })
    await seedDatabase(db)
    const rollback = new Error('rollback textbook fixtures')
    await assert.rejects(
      db.transaction(async (tx) => {
        // Use an unused future year so this test does not depend on other catalogue runs.
        const filter = { ...criteria, academicYear: '2098-99' },
          key = textbookKey(filter)
        const identities = []
        const [type] = await tx
          .select()
          .from(t.learnerTypes)
          .where(eq(t.learnerTypes.code, 'INDEPENDENT'))
        for (const first_name of ['Reader A', 'Reader B']) {
          const username = 'reader_' + randomUUID().replaceAll('-', '')
          const [user] = await tx
            .insert(t.users)
            .values({
              first_name,
              username,
              email: username + '@example.test',
              password_hash: 'unused',
            })
            .returning()
          await tx
            .insert(t.learnerProfiles)
            .values({ user_id: user.id, learner_type_id: type.id })
          const token = newToken()
          await tx.insert(t.sessions).values({
            user_id: user.id,
            token_hash: tokenHash(token),
            expires_at: new Date(Date.now() + 3600000),
          })
          identities.push({ id: user.id, cookie: `${sessionCookie}=${token}` })
        }
        const queued = []
        const app = buildApp({
          db: tx,
          knowledgeQueueFactory: () => ({
            queue: {
              add: async (kind, data) => queued.push({ kind, ...data }),
            },
            close: async () => {},
          }),
        })
        const request = (person, method, path, body) =>
          app.inject({
            method,
            url: '/api' + path,
            headers: { cookie: person.cookie, 'x-csrf-protection': '1' },
            ...(body ? { payload: body } : {}),
          })
        try {
          const first = await request(
            identities[0],
            'POST',
            '/syllabus/textbooks/resolve',
            filter,
          )
          assert.equal(first.statusCode, 202, first.body)
          const second = await request(
            identities[1],
            'POST',
            '/syllabus/textbooks/resolve',
            { ...filter, subject: 'Mathematics', language: 'english' },
          )
          assert.equal(second.statusCode, 202, second.body)
          assert.equal(first.json().id, second.json().id)
          assert.equal(second.json().reused, true)
          const [catalog] = await tx
            .select()
            .from(k.textbookCatalogs)
            .where(eq(k.textbookCatalogs.cache_key, key))
          const [job] = await tx
            .select()
            .from(k.ingestionJobs)
            .where(eq(k.ingestionJobs.id, catalog.job_id))
          let resolutions = 0
          await resolveTextbookCatalog(tx, job, {
            resolver: async (source, scope, { onBook }) => {
              resolutions++
              await onBook({
                title: 'Shared Physics Textbook',
                subject: 'Physics',
                url: 'https://ncert.nic.in/textbook/pdf/shared-physics.pdf',
                metadata: {
                  resolver: 'TEST_CATALOGUE',
                  chapters: [
                    {
                      number: 1,
                      title: 'Chapter 1',
                      url: 'https://ncert.nic.in/textbook/pdf/shared-physics.pdf',
                    },
                  ],
                  editionNote: 'Verified file',
                },
              })
              return { resolved: 1, partial: false }
            },
          })
          const third = await request(
            identities[1],
            'POST',
            '/syllabus/textbooks/resolve',
            filter,
          )
          assert.equal(third.statusCode, 200, third.body)
          assert.equal(third.json().reused, true)
          assert.equal(third.json().id, first.json().id)
          assert.equal(resolutions, 1)
          const listed = await request(
            identities[1],
            'GET',
            '/syllabus/resources?' +
              new URLSearchParams({
                boardCode: 'CBSE',
                grade: '11',
                academicYear: '2098-99',
                language: 'English',
              }),
          )
          assert.equal(listed.statusCode, 200, listed.body)
          assert.ok(
            listed
              .json()
              .resources.some(
                (row) =>
                  row.title === 'Shared Physics Textbook' &&
                  row.visibility === 'GLOBAL',
              ),
          )
          assert.equal(listed.json().textbookCatalog.status, 'READY')
          const jobResponse = await request(
            identities[1],
            'GET',
            '/knowledge/jobs/' + job.id,
          )
          assert.equal(jobResponse.statusCode, 200)
          assert.equal(jobResponse.json().requested_by, undefined)
          await tx
            .update(k.textbookCatalogs)
            .set({ refresh_after: new Date(0) })
            .where(eq(k.textbookCatalogs.cache_key, key))
          const refresh = await ensureTextbookCatalog(
            tx,
            filter,
            identities[1].id,
          )
          assert.notEqual(refresh.job_id, job.id)
          const [newJob] = await tx
            .select()
            .from(k.ingestionJobs)
            .where(eq(k.ingestionJobs.id, refresh.job_id))
          await resolveTextbookCatalog(tx, newJob, {
            resolver: async () => {
              throw Error('Publisher unavailable')
            },
          })
          assert.equal(
            (await ensureTextbookCatalog(tx, filter, identities[0].id)).job_id,
            refresh.job_id,
          )
          assert.ok(
            (
              await request(
                identities[0],
                'GET',
                '/syllabus/resources?' +
                  new URLSearchParams({
                    boardCode: 'CBSE',
                    grade: '11',
                    academicYear: '2098-99',
                    language: 'English',
                  }),
              )
            )
              .json()
              .resources.some((row) => row.title === 'Shared Physics Textbook'),
          )
          assert.equal(new Set(queued.map((job) => job.id)).size, 1)
        } finally {
          await app.close()
        }
        throw rollback
      }),
      (error) => error === rollback,
    )
  } finally {
    await client.end()
  }
})
test('public catalogue forms select the requested class and medium and exclude a conflicting class', async () => {
  const source = {
      source_url: 'https://publisher.example/',
      allowed_hosts: ['publisher.example'],
    },
    visited = [],
    books = []
  const form =
    '<form action="/books" method="get"><select name="grade"><option value="8">Class VIII</option><option value="11">Class XI</option></select><select name="medium"><option value="en">English</option><option value="ta">Tamil</option></select></form>'
  const result = await resolvePublisher(source, criteria, {
    onBook: async (book) => books.push(book),
    fetcher: async (url) => {
      visited.push(url)
      return {
        url,
        mime: url.endsWith('.pdf') ? 'application/pdf' : 'text/html',
        bytes: Buffer.from(
          url.endsWith('/robots.txt')
            ? '<html>Home</html>'
            : url.endsWith('.pdf')
              ? '%PDF-1.7'
              : url.includes('/books?')
                ? '<h1>Textbook downloads</h1><a href="physics.pdf">Physics</a><a href="other.pdf">Class VIII textbook</a>'
                : form,
        ),
      }
    },
  })
  assert.ok(
    visited.some(
      (url) => url.includes('grade=11') && url.includes('medium=en'),
    ),
  )
  assert.equal(result.resolved, 1)
  assert.equal(books[0].title, 'Physics')
})
