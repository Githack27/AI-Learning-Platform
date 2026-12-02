import { test, after } from 'node:test'
import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { fileURLToPath } from 'node:url'
import { migrate } from 'drizzle-orm/postgres-js/migrator'
import { eq, sql } from 'drizzle-orm'
import {
  normalizeUrl,
  publicAddress,
  matchesHost,
  safeFetch,
} from '../src/knowledge/safety.js'
import {
  queriesFor,
  evaluateResult,
  createSearchProvider,
  criteriaKey,
} from '../src/knowledge/providers.js'
import {
  classificationSchema,
  validateEvidence,
} from '../src/knowledge/contracts.js'
import { chunkSections } from '../src/knowledge/processing.js'
import { reciprocalRankFuse } from '../src/knowledge/semantic.js'
import { academicYear, adminUserAllowed } from '../src/knowledge/routes.js'
import { connectDatabase } from '../src/db/client.js'
import { seedDatabase } from '../src/db/seed.js'
import { buildApp } from '../src/app.js'
import { newToken, tokenHash, sessionCookie } from '../src/auth/security.js'
import * as t from '../src/db/schema.js'
import * as k from '../src/db/knowledge-schema.js'

test('acquisition rejects local networks, literals, unsafe schemes, credentials and disguised hosts', async () => {
  for (const value of [
    '127.0.0.1',
    '10.1.2.3',
    '169.254.169.254',
    '172.16.1.1',
    '192.168.1.2',
    '100.64.0.1',
    '::1',
    '::ffff:127.0.0.1',
    'fc00::1',
    '2001:db8::1',
  ])
    assert.equal(publicAddress(value), false, value)
  assert.equal(publicAddress('8.8.8.8'), true)
  for (const value of [
    'file:///etc/passwd',
    'ftp://example.com/doc',
    'http://127.0.0.1/file',
    'http://2130706433/file',
    'http://[::1]/',
    'https://user:password@example.com',
    'https://example.com:8080',
  ])
    assert.throws(() => normalizeUrl(value))
  assert.equal(matchesHost('ncert.nic.in.evil.test', ['ncert.nic.in']), false)
  assert.equal(
    normalizeUrl('https://ncert.nic.in/a?utm_source=x&b=2#part'),
    'https://ncert.nic.in/a?b=2',
  )
  await assert.rejects(
    safeFetch('http://localhost/private'),
    /restricted|fetch failed/,
  )
})
test('admin email allowlists require verified ownership; account UUID grants are explicit', () => {
  const user = {
    id: randomUUID(),
    email: 'owner@example.test',
    is_email_verified: false,
  }
  assert.equal(
    adminUserAllowed(user, { userIds: '', emails: user.email }),
    false,
  )
  assert.equal(
    adminUserAllowed(
      { ...user, is_email_verified: true },
      { userIds: '', emails: user.email },
    ),
    true,
  )
  assert.equal(adminUserAllowed(user, { userIds: user.id, emails: '' }), true)
})
const criteria = {
  country: 'IN',
  boardCode: 'CBSE',
  board: 'Central Board of Secondary Education',
  grade: '11',
  academicYear: '2026-27',
  language: 'English',
  subject: 'Physics',
  resourceTypes: ['SYLLABUS', 'TEXTBOOK'],
}
test('discovery queries are generic and source credibility never approves a result', () => {
  const queries = queriesFor(criteria)
  assert.equal(queries.length, 2)
  assert.ok(
    queries.every(
      (query) => query.includes('Class 11') && query.includes('2026-27'),
    ),
  )
  const sources = [
    {
      id: 'publisher',
      is_active: true,
      allowed_hosts: ['cbseacademic.nic.in'],
      board_codes: ['CBSE'],
      credibility_status: 'VERIFIED',
    },
  ]
  const verdict = evaluateResult(
    {
      url: 'https://cbseacademic.nic.in/a.pdf',
      title: 'Class 11 Physics 2026-27',
      snippet: '',
    },
    criteria,
    sources,
  )
  assert.equal(verdict.source.id, 'publisher')
  assert.equal(verdict.relevance, 1)
  assert.deepEqual(verdict.warnings, [])
  const mirror = evaluateResult(
    {
      url: 'https://cbseacademic.nic.in.evil.test/a.pdf',
      title: 'Class 11 Physics',
      snippet: '',
    },
    criteria,
    sources,
  )
  assert.equal(mirror.source, undefined)
  assert.ok(mirror.warnings.some((warning) => warning.includes('year')))
  assert.equal(
    criteriaKey(criteria),
    criteriaKey(Object.fromEntries(Object.entries(criteria).reverse())),
  )
})
test('replaceable provider maps bounded metadata without exposing raw responses or unsafe links', async () => {
  const provider = createSearchProvider(
    { KNOWLEDGE_SEARCH_PROVIDER: 'tavily', TAVILY_API_KEY: 'test-key' },
    async (url, options) => {
      assert.equal(url, 'https://api.tavily.com/search')
      assert.equal(JSON.parse(options.body).include_raw_content, false)
      return {
        ok: true,
        json: async () => ({
          results: [
            {
              title: 'Physics',
              url: 'https://example.com/a?utm_medium=x',
              content: 'Class 11',
            },
            { title: 'bad', url: 'javascript:alert(1)' },
          ],
        }),
      }
    },
  )
  assert.equal((await provider.search('physics')).length, 1)
  await assert.rejects(
    createSearchProvider({}).search('physics'),
    /not configured/,
  )
})
test('classification evidence validation rejects invented pages, titles and cyclic hierarchy', () => {
  const base = {
    documentType: 'SYLLABUS',
    board: 'CBSE',
    grade: '11',
    academicYear: '2026-27',
    medium: 'English',
    publisher: null,
    edition: null,
    nodes: [
      {
        type: 'CHAPTER',
        title: 'Units and Measurements',
        page: 2,
        evidence: 'Chapter 1 Units and Measurements',
        parentIndex: null,
      },
    ],
  }
  const sections = [
    {
      page: 2,
      text: 'Chapter 1 Units and Measurements. This is the official source.',
    },
  ]
  assert.equal(
    validateEvidence(classificationSchema.parse(base), sections).nodes.length,
    1,
  )
  for (const changes of [
    { page: 99 },
    { title: 'Invented Chapter' },
    { parentIndex: 0 },
    { evidence: 'Fake source quote' },
  ])
    assert.throws(() =>
      validateEvidence(
        { ...base, nodes: [{ ...base.nodes[0], ...changes }] },
        sections,
      ),
    )
})
test('chunks preserve page provenance, hybrid ranking deduplicates results and Indian academic years use April boundaries', () => {
  const chunks = chunkSections([
    { page: 3, text: 'a'.repeat(4000), heading: 'Mechanics' },
  ])
  assert.equal(chunks.length, 3)
  assert.ok(
    chunks.every(
      (row) => row.page_number === 3 && row.chunk_content.length <= 1800,
    ),
  )
  assert.deepEqual(
    reciprocalRankFuse(
      [{ id: 'a' }, { id: 'b' }],
      [{ id: 'b' }, { id: 'c' }],
    ).map((row) => row.id),
    ['b', 'a', 'c'],
  )
  assert.equal(academicYear(new Date('2026-03-31T17:00:00Z')), '2025-26')
  assert.equal(academicYear(new Date('2026-03-31T19:00:00Z')), '2026-27')
})

test('knowledge APIs enforce profile defaults, reviewed resources, private isolation, admin approval and immutable curricula', async () => {
  const url = process.env.TEST_DATABASE_URL
  assert.ok(
    url && new URL(url).pathname.endsWith('_test'),
    'Use a dedicated _test database.',
  )
  const { db, client } = connectDatabase(url)
  const originalAdmin = process.env.KNOWLEDGE_ADMIN_EMAILS
  try {
    await migrate(db, {
      migrationsFolder: fileURLToPath(new URL('../drizzle', import.meta.url)),
    })
    await seedDatabase(db)
    await assert.rejects(
      db.transaction(async (tx) => {
        const [type] = await tx
          .select()
          .from(t.learnerTypes)
          .where(eq(t.learnerTypes.code, 'SCHOOL'))
        const [board] = await tx
          .select()
          .from(t.educationBoards)
          .where(eq(t.educationBoards.code, 'CBSE'))
        const [grade] = await tx
          .select()
          .from(t.schoolClasses)
          .where(eq(t.schoolClasses.code, 'CLASS_11'))
        const identities = []
        for (const label of ['alice', 'bob']) {
          const name = label + randomUUID().replaceAll('-', '')
          const [user] = await tx
            .insert(t.users)
            .values({
              first_name: label,
              username: name,
              email: `${name}@example.test`,
              password_hash: 'unused-test-hash',
              is_email_verified: label === 'alice',
            })
            .returning()
          const [profile] = await tx
            .insert(t.learnerProfiles)
            .values({ user_id: user.id, learner_type_id: type.id })
            .returning()
          await tx.insert(t.schoolDetails).values({
            learner_profile_id: profile.id,
            education_board_id: board.id,
            school_class_id: grade.id,
            academic_start_year: 2026,
            academic_end_year: 2027,
          })
          const token = newToken()
          await tx.insert(t.sessions).values({
            user_id: user.id,
            token_hash: tokenHash(token),
            expires_at: new Date(Date.now() + 86400000),
          })
          identities.push({
            user,
            profile,
            headers: {
              cookie: `${sessionCookie}=${token}`,
              'x-csrf-protection': '1',
            },
          })
        }
        const [alice, bob] = identities
        process.env.KNOWLEDGE_ADMIN_EMAILS = alice.user.email
        const app = buildApp({ db: tx, authLimit: 1000 })
        try {
          assert.equal(
            (await app.inject('/api/syllabus/context')).statusCode,
            401,
          )
          const invalidUpload = {
            title: 'Invalid PDF',
            filename: 'invalid.pdf',
            mime: 'application/pdf',
            content: Buffer.from('not a PDF').toString('base64'),
          }
          assert.equal(
            (
              await app.inject({
                url: '/api/knowledge/uploads',
                method: 'POST',
                headers: { 'x-csrf-protection': '1' },
                payload: invalidUpload,
              })
            ).statusCode,
            401,
          )
          for (let attempt = 0; attempt < 2; attempt++)
            assert.equal(
              (
                await app.inject({
                  url: '/api/knowledge/uploads',
                  method: 'POST',
                  headers: bob.headers,
                  payload: invalidUpload,
                })
              ).statusCode,
              400,
            )
          const context = (
            await app.inject({
              url: '/api/syllabus/context',
              headers: alice.headers,
            })
          ).json()
          assert.equal(context.criteria.boardCode, 'CBSE')
          assert.equal(context.criteria.grade, '11')
          assert.equal(context.isAdmin, true)
          const [sharedDiscovery] = await tx
            .insert(k.ingestionJobs)
            .values({
              kind: 'DISCOVER',
              criteria,
              requested_by: alice.user.id,
              status: 'REVIEW_REQUIRED',
            })
            .returning()
          const sharedJob = await app.inject({
            url: `/api/knowledge/jobs/${sharedDiscovery.id}`,
            headers: bob.headers,
          })
          assert.equal(sharedJob.statusCode, 200)
          assert.equal(sharedJob.json().requested_by, undefined)
          assert.equal(sharedJob.json().criteria, undefined)
          const resourceQuery =
            '/api/syllabus/resources?boardCode=CBSE&grade=11&academicYear=2026-27&language=English'
          const listed = (
            await app.inject({ url: resourceQuery, headers: alice.headers })
          ).json()
          assert.ok(
            listed.resources.some(
              (row) => row.resource_type === 'SYLLABUS' && !row.is_portal,
            ),
          )
          assert.ok(
            listed.resources.some((row) => row.resource_type === 'TEXTBOOK'),
          )
          assert.ok(listed.resources.every((row) => row.status === 'APPROVED'))
          const [secret] = await tx
            .insert(k.sourceDocuments)
            .values({
              title: 'Bob private study notes',
              document_type: 'STUDY_MATERIAL',
              visibility: 'PRIVATE',
              owner_learner_profile_id: bob.profile.id,
              status: 'REVIEW_REQUIRED',
            })
            .returning()
          await tx.insert(k.knowledgeChunks).values({
            document_id: secret.id,
            chunk_index: 0,
            chunk_content: 'unfindablesecret neutron notes',
            page_number: 1,
          })
          assert.equal(
            (
              await app.inject({
                url: `/api/knowledge/documents/${secret.id}`,
                headers: alice.headers,
              })
            ).statusCode,
            404,
          )
          assert.equal(
            (
              await app.inject({
                url: `/api/knowledge/documents/${secret.id}`,
                headers: bob.headers,
              })
            ).statusCode,
            200,
          )
          const adminList = (
            await app.inject({
              url: '/api/admin/knowledge',
              headers: alice.headers,
            })
          ).json()
          assert.ok(!adminList.documents.some((row) => row.id === secret.id))
          assert.equal(
            (
              await app.inject({
                url: '/api/admin/knowledge',
                headers: bob.headers,
              })
            ).statusCode,
            403,
          )
          const search = async (headers) =>
            (
              await app.inject({
                url: '/api/learning/ask',
                method: 'POST',
                headers,
                payload: { query: 'unfindablesecret' },
              })
            ).json()
          assert.equal((await search(alice.headers)).citations.length, 0)
          assert.equal((await search(bob.headers)).citations.length, 1)
          const [document] = await tx
            .insert(k.sourceDocuments)
            .values({
              title: 'Test verified syllabus',
              source_url: 'https://example.test/versioned-syllabus.pdf',
              document_type: 'SYLLABUS',
              visibility: 'GLOBAL',
              status: 'REVIEW_REQUIRED',
              checksum: randomUUID(),
              extraction: {
                sections: [{ page: 1, text: 'Chapter 1 Measurement' }],
              },
              classification: {
                documentType: 'SYLLABUS',
                board: 'CBSE',
                grade: '11',
                academicYear: '2026-27',
                medium: 'English',
                publisher: null,
                edition: null,
                nodes: [
                  {
                    type: 'CHAPTER',
                    title: 'Measurement',
                    page: 1,
                    evidence: 'Chapter 1 Measurement',
                    parentIndex: null,
                  },
                ],
              },
            })
            .returning()
          const review = (payload, id = document.id) =>
            app.inject({
              url: `/api/admin/knowledge/documents/${id}/review`,
              method: 'POST',
              headers: alice.headers,
              payload,
            })
          assert.equal((await review({ decision: 'APPROVE' })).statusCode, 400)
          assert.equal(
            (
              await review({
                decision: 'APPROVE',
                metadataConfirmed: true,
                rightsConfirmed: true,
                criteria,
              })
            ).statusCode,
            200,
          )
          const [version] = await tx
            .select()
            .from(k.curriculumVersions)
            .where(eq(k.curriculumVersions.source_document_id, document.id))
          assert.equal(version.status, 'APPROVED')
          const structure = (
            await app.inject({
              url: `/api/curricula/${version.id}/structure`,
              headers: bob.headers,
            })
          ).json()
          assert.equal(structure.nodes[0].source_page_number, 1)
          const { id: _oldId, created_at: _created, ...copy } = document
          const [revision] = await tx
            .insert(k.sourceDocuments)
            .values({
              ...copy,
              title: 'Revised verified syllabus',
              checksum: randomUUID(),
            })
            .returning()
          const approvedRevision = await review(
            {
              decision: 'APPROVE',
              metadataConfirmed: true,
              rightsConfirmed: true,
              criteria,
            },
            revision.id,
          )
          assert.equal(approvedRevision.statusCode, 200, approvedRevision.body)
          const versions = await tx
            .select()
            .from(k.curriculumVersions)
            .where(eq(k.curriculumVersions.source_document_id, revision.id))
          assert.equal(versions.length, 1)
          // Savepoints recover from expected invariant failures without aborting the fixture transaction.
          await assert.rejects(
            tx.transaction((inner) =>
              inner
                .update(k.curriculumVersions)
                .set({ academic_year: '2027-28' })
                .where(eq(k.curriculumVersions.id, version.id)),
            ),
            /Failed query/,
          )
          await assert.rejects(
            tx.transaction((inner) =>
              inner
                .update(k.sourceDocuments)
                .set({ title: 'changed' })
                .where(eq(k.sourceDocuments.id, document.id)),
            ),
            /Failed query/,
          )
          await assert.rejects(
            tx.transaction((inner) =>
              inner
                .update(k.curriculumNodes)
                .set({ title: 'changed' })
                .where(eq(k.curriculumNodes.curriculum_version_id, version.id)),
            ),
            /Failed query/,
          )
        } finally {
          await app.close()
        }
        throw new Error('Rollback knowledge fixtures')
      }),
      /Rollback knowledge fixtures/,
    )
  } finally {
    if (originalAdmin === undefined) delete process.env.KNOWLEDGE_ADMIN_EMAILS
    else process.env.KNOWLEDGE_ADMIN_EMAILS = originalAdmin
    await client.end()
  }
})
