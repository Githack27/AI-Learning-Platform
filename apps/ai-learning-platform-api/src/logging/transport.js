import { writeSync } from 'node:fs'
import build from 'pino-abstract-transport'
import { formatLog } from './format.js'

// Formatting happens in Pino's worker, away from the request/event loop.
export default function transport({ processName = 'ed-api' } = {}) {
  return build(async (source) => {
    for await (const record of source) {
      // Write the worker's fd directly: its stdout message bridge can lose the
      // final lines when a short-lived migration process exits.
      writeSync(1, formatLog(record, processName))
    }
  })
}
