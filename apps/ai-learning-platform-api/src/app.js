import Fastify from 'fastify'

export function buildApp(options = {}) {
  const app = Fastify(options)

  app.get('/api/health', async () => ({ status: 'ok' }))

  app.get('/api/hello', async () => ({
    message: 'Hello from the AI Learning Platform API!',
  }))

  return app
}
