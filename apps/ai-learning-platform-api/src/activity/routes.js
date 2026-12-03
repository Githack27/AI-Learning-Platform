import { authenticatedUser } from '../auth/routes.js'
import { getDailyActivity } from './service.js'

export function registerActivityRoutes(app, db) {
  app.get('/api/activity', async (request, reply) => {
    const user = await authenticatedUser(db, request)
    reply.header('Cache-Control', 'private, no-store')
    return getDailyActivity(db, user.id)
  })
}
