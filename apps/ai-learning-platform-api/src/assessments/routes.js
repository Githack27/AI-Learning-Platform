import { z } from 'zod'
import { eq, sql } from 'drizzle-orm'
import { authenticatedUser } from '../auth/routes.js'
import { fail, parse } from '../http/validation.js'
import { assessments } from '../db/assessment-schema.js'
import {
  assessmentList,
  assessmentView,
  ownedAssessment,
  latestSubmission,
  submitPdf,
  questionPdf,
} from './service.js'
import { MAX_PDF_BYTES } from './documents.js'
export function registerAssessmentRoutes(app, db, { fetcher, store } = {}) {
  let activeUploads = 0
  app.register(async (scoped) => {
    scoped.addContentTypeParser('application/pdf', (_request, payload, done) =>
      done(null, payload),
    )
    scoped.addHook('onRequest', async (request, reply) => {
      if (request.url.startsWith('/api/assessments'))
        reply.header('Cache-Control', 'private, no-store')
    })
    scoped.get('/api/assessments', async (request) =>
      assessmentList(db, (await authenticatedUser(db, request)).id),
    )
    scoped.get('/api/assessments/:id', async (request) => {
      const user = await authenticatedUser(db, request),
        id = parse(z.uuid(), request.params.id)
      const row = await ownedAssessment(db, user.id, id)
      await db
        .update(assessments)
        .set({ opened_at: sql`coalesce(${assessments.opened_at},now())` })
        .where(eq(assessments.id, id))
      return assessmentView(
        { ...row, opened_at: row.opened_at || new Date() },
        await latestSubmission(db, id),
      )
    })
    scoped.get(
      '/api/assessments/:id/paper.pdf',
      { config: { rateLimit: { max: 10, timeWindow: '1 minute' } } },
      async (request, reply) => {
        const user = await authenticatedUser(db, request),
          id = parse(z.uuid(), request.params.id)
        const bytes = await questionPdf(db, user.id, id, { fetcher })
        return reply
          .type('application/pdf')
          .header(
            'Content-Disposition',
            `attachment; filename="assessment-${id}.pdf"`,
          )
          .send(bytes)
      },
    )
    scoped.post(
      '/api/assessments/:id/submissions',
      {
        bodyLimit: MAX_PDF_BYTES,
        config: { rateLimit: { max: 6, timeWindow: '15 minutes' } },
      },
      async (request, reply) => {
        const user = await authenticatedUser(db, request),
          id = parse(z.uuid(), request.params.id)
        await ownedAssessment(db, user.id, id)
        const requestId = parse(z.uuid(), request.headers['x-request-id'])
        let filename
        try {
          filename = decodeURIComponent(
            String(request.headers['x-filename'] || 'scan.pdf'),
          )
        } catch {
          fail('Invalid filename.', 400)
        }
        // oxlint-disable-next-line no-control-regex -- Strip unsafe filename control characters.
        filename = filename.replace(/[\x00-\x1f\x7f/\\]/g, '_').slice(0, 160)
        if (!/\.pdf$/i.test(filename))
          fail('Only PDF submissions are accepted.', 400)
        if (activeUploads >= 1)
          fail(
            'An assessment upload is already in progress. Please retry shortly.',
            503,
          )
        activeUploads++
        try {
          const chunks = []
          let size = 0
          for await (const chunk of request.body) {
            size += chunk.length
            if (size > MAX_PDF_BYTES) fail('The PDF exceeds 25 MB.', 413)
            chunks.push(chunk)
          }
          const result = await submitPdf(
            db,
            user.id,
            id,
            requestId,
            filename,
            Buffer.concat(chunks, size),
            { store },
          )
          return reply.code(202).send(result)
        } finally {
          activeUploads--
        }
      },
    )
  })
}
