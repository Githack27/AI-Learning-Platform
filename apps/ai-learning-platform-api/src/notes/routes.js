import { z } from 'zod'
import { authenticatedUser } from '../auth/routes.js'
import { parse } from '../http/validation.js'
import {
  listNotes,
  getNote,
  saveNote,
  deleteNote,
  noteInput,
} from './service.js'
export function registerNoteRoutes(app, db, { store } = {}) {
  const options = (request) => ({ store, logger: request.log })
  app.addHook('onSend', async (request, reply) => {
    if (request.url.startsWith('/api/notes'))
      reply.header('Cache-Control', 'private, no-store')
  })
  app.get('/api/notes', async (request) => {
    const user = await authenticatedUser(db, request)
    return listNotes(db, user.id)
  })
  app.get('/api/notes/:id', async (request) => {
    const user = await authenticatedUser(db, request)
    return getNote(
      db,
      user.id,
      parse(z.uuid(), request.params.id),
      options(request),
    )
  })
  app.put(
    '/api/notes/:id',
    {
      bodyLimit: 1600000,
      config: { rateLimit: { max: 60, timeWindow: '1 minute' } },
    },
    async (request) => {
      const user = await authenticatedUser(db, request)
      return saveNote(
        db,
        user.id,
        parse(z.uuid(), request.params.id),
        parse(noteInput, request.body),
        options(request),
      )
    },
  )
  app.delete('/api/notes/:id', async (request) => {
    const user = await authenticatedUser(db, request)
    const body = parse(z.object({ revision: z.uuid() }).strict(), request.body)
    return deleteNote(
      db,
      user.id,
      parse(z.uuid(), request.params.id),
      body.revision,
      options(request),
    )
  })
  app.get('/api/notes/:id/download', async (request, reply) => {
    const user = await authenticatedUser(db, request)
    const note = await getNote(
      db,
      user.id,
      parse(z.uuid(), request.params.id),
      options(request),
    )
    const name =
      (note.title.replace(/[\x00-\x1f\x7f/\\]/g, '').slice(0, 100) || 'Note') +
      '.' +
      note.format
    return reply
      .type('text/plain; charset=utf-8')
      .header(
        'Content-Disposition',
        `attachment; filename="note.${note.format}"; filename*=UTF-8''${encodeURIComponent(name).replace(/'/g, '%27')}`,
      )
      .send(note.content)
  })
}
