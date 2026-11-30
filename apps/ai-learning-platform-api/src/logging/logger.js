import { fileURLToPath } from 'node:url'
import pino from 'pino'
import { processLabel } from './format.js'

function serializeError(error) {
  if (error == null) return error
  const code = error.code || error.cause?.code
  const databaseError =
    !!error.query ||
    (typeof code === 'string' && /^\d{2}[0-9A-Z]{3}$/.test(code))
  return {
    type: error.name || 'Error',
    ...(code ? { code } : {}),
    // Drizzle messages can embed bound SQL parameters; never print those values.
    message: databaseError
      ? 'Database operation failed.'
      : String(error.message || error),
    ...(error.stack
      ? {
          stack: error.stack
            .split('\n')
            .filter((line) => /^\s*at /.test(line))
            .join('\n'),
        }
      : {}),
  }
}

export function createLogger({
  processName = process.env.LOG_PROCESS_NAME || 'ed-api',
  destination,
  level = process.env.LOG_LEVEL || 'info',
} = {}) {
  const options = {
    level,
    base: undefined,
    redact: {
      paths: [
        'password',
        'password_hash',
        'token',
        'authorization',
        'api_key',
        'key',
        'tavilyKey',
        'key_cipher',
        'tavily_cipher',
        '*.key',
        '*.tavilyKey',
        '*.key_cipher',
        '*.tavily_cipher',
        '*.password',
        '*.password_hash',
        '*.token',
        '*.authorization',
        '*.api_key',
        'req.headers.cookie',
        'req.headers.authorization',
        'res.headers.set-cookie',
      ],
      censor: '[REDACTED]',
    },
    serializers: {
      req: (request) => ({
        method: request.method,
        path: String(request.url || '').split('?')[0],
      }),
      res: (reply) => ({ statusCode: reply.statusCode }),
      err: serializeError,
    },
  }
  if (!destination)
    options.transport = {
      target: fileURLToPath(new URL('./transport.js', import.meta.url)),
      options: { processName: processLabel(processName) },
    }
  return destination ? pino(options, destination) : pino(options)
}
