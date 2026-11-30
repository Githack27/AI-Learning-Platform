import { fileURLToPath } from 'node:url'
import { migrate } from 'drizzle-orm/postgres-js/migrator'
import { connectDatabase } from './client.js'
import { seedDatabase } from './seed.js'
import { syncBoards } from './boards.js'
import { createLogger } from '../logging/logger.js'

const command = process.argv[2]
if (!['migrate', 'seed', 'boards', 'setup', 'init'].includes(command))
  throw new Error('Use migrate, seed, boards, setup or init.')
const logger = createLogger({ processName: 'ed-migrate' })
const { db, client } = connectDatabase(process.env.DATABASE_URL, {
  max: 1,
  onnotice: (notice) => logger.debug({ code: notice.code }, notice.message),
})
try {
  if (['migrate', 'setup', 'init'].includes(command)) {
    await migrate(db, {
      migrationsFolder: fileURLToPath(
        new URL('../../drizzle', import.meta.url),
      ),
    })
    logger.info('Database migrations applied.')
  }
  if (['seed', 'setup', 'init'].includes(command)) {
    await seedDatabase(db)
    logger.info('Lookup catalog seeded.')
  }
  if (command === 'boards' || command === 'setup') {
    logger.info(
      `Loaded ${await syncBoards(db)} education board choices from the reviewed India catalog.`,
    )
  }
} finally {
  await client.end()
}
