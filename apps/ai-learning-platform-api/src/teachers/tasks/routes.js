import { z } from 'zod'
import { authenticatedUser } from '../../auth/routes.js'
import { fail, parse } from '../../http/validation.js'
import * as contracts from './contracts.js'
import * as tasks from './service.js'

export function registerClassTaskRoutes(app, db) {
  const forRole = (role, handler) => async (request, reply) => {
    reply.header('Cache-Control', 'private, no-store')
    const user = await authenticatedUser(db, request)
    if (user.role_code !== role)
      fail('Your account cannot perform this action.', 403)
    return handler(request, user.id)
  }
  const teacher = (handler) => forRole('TEACHER', handler)
  const student = (handler) => forRole('STUDENT', handler)
  const id = (request) => parse(z.uuid(), request.params.id)
  const page = (request) => parse(contracts.paging, request.query).page
  const root = '/api/teachers/tasks'
  app.get(
    root,
    teacher((req, user) => tasks.listTeacherTasks(db, user, page(req))),
  )
  app.post(
    root,
    teacher((req, user) => {
      const data = parse(contracts.createDraft, req.body)
      return tasks.saveTask(db, user, data.id, data)
    }),
  )
  app.patch(
    root + '/:id',
    teacher((req, user) =>
      tasks.saveTask(db, user, id(req), parse(contracts.updateDraft, req.body)),
    ),
  )
  app.delete(
    root + '/:id',
    teacher((req, user) =>
      tasks.discardDraft(
        db,
        user,
        id(req),
        parse(z.strictObject({ version: contracts.version }), req.body).version,
      ),
    ),
  )
  app.post(
    root + '/:id/publish',
    teacher((req, user) =>
      tasks.publishTask(
        db,
        user,
        id(req),
        parse(contracts.publication, req.body),
      ),
    ),
  )
  app.get(
    root + '/:id/submissions',
    teacher((req, user) => tasks.listSubmissions(db, user, id(req), page(req))),
  )
  app.put(
    root + '/:id/submissions/:student',
    teacher((req, user) =>
      tasks.reviewAnswer(
        db,
        user,
        id(req),
        parse(z.uuid(), req.params.student),
        parse(contracts.review, req.body),
      ),
    ),
  )
  app.get(
    '/api/class-tasks/summary',
    student((_req, user) => tasks.classTaskSummaries(db, user)),
  )
  app.get(
    '/api/class-tasks',
    student((req, user) => tasks.listStudentTasks(db, user, page(req))),
  )
  app.get(
    '/api/class-tasks/:id',
    student((req, user) => tasks.readStudentTask(db, user, id(req))),
  )
  app.put(
    '/api/class-tasks/:id/answer',
    { bodyLimit: 100000 },
    student((req, user) =>
      tasks.submitAnswer(
        db,
        user,
        id(req),
        parse(contracts.answer, req.body).answer,
      ),
    ),
  )
}
