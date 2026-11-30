import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  composeArgs,
  fillEnvironment,
  cleanupCandidates,
  validateHostPorts,
} from './platform.mjs'

test('initial setup generates private credentials once and repeated runs preserve them', () => {
  const template =
    'APP_DB_PASSWORD=learning_platform_dev\nLITELLM_MASTER_KEY=GENERATE_ON_SETUP\nLITELLM_SALT_KEY=GENERATE_ON_SETUP\n'
  let count = 0
  const first = fillEnvironment(template, '', () => `random-${++count}`)
  assert.match(first, /LITELLM_MASTER_KEY=sk-random-1/)
  assert.match(first, /LITELLM_SALT_KEY=random-2/)
  assert.equal(
    fillEnvironment(template, first, () => {
      throw new Error('Must never rotate')
    }),
    first,
  )
  assert.match(first, /APP_DB_PASSWORD=learning_platform_dev/)
})
test('new environment options are appended without replacing user settings', () => {
  const result = fillEnvironment(
    'WEB_PORT=5173\nAPI_DB_POOL_SIZE=8\n',
    'WEB_PORT=9000\n# Keep my settings\n',
  )
  assert.match(result, /WEB_PORT=9000/)
  assert.match(result, /# Keep my settings/)
  assert.match(result, /API_DB_POOL_SIZE=8/)
})
test('full and core stacks select the correct profiles without deleting data', () => {
  const full = composeArgs()
  assert.equal(full[full.indexOf('--profile') + 1], 'ai')
  assert.equal(composeArgs({ core: true }).includes('--profile'), false)
  assert.ok(!full.includes('--volumes'))
})
test('development and GPU overrides merge after the base configuration', () => {
  const args = composeArgs({ development: true, gpu: true, tools: true })
  const files = args.filter((v) => v.endsWith('.yaml'))
  assert.ok(files[0].endsWith('compose.yaml'))
  assert.ok(files[1].endsWith('compose.dev.yaml'))
  assert.ok(files[2].endsWith('compose.gpu.yaml'))
  assert.throws(
    () => composeArgs({ core: true, gpu: true }),
    /requires the full AI stack/,
  )
})

test('legacy debug flag still adds the compatible override', () => {
  assert.ok(!composeArgs().some((arg) => arg.endsWith('compose.debug.yaml')))
  assert.ok(
    composeArgs({ debug: true }).some((arg) =>
      arg.endsWith('compose.debug.yaml'),
    ),
  )
})

test('cleanup only selects stopped helpers/tests owned by this project', () => {
  const labels = {
    'com.docker.compose.project': 'ai-learning-platform',
    'com.docker.compose.service': 'api-test',
  }
  const ownTest = { ID: 'aaa', State: 'exited', Labels: labels }
  const runningTest = { ID: 'bbb', State: 'running', Labels: labels }
  const otherTest = {
    ID: 'ccc',
    State: 'exited',
    Labels: { ...labels, 'com.docker.compose.project': 'another-project' },
  }
  const stoppedDatabase = {
    ID: 'ddd',
    State: 'exited',
    Labels: { ...labels, 'com.docker.compose.service': 'postgres' },
  }
  const helper = {
    ID: 'eee',
    State: 'exited',
    Labels: { ...labels, 'com.docker.compose.service': 'migrate' },
  }
  const databaseInit = {
    ID: 'fff',
    State: 'exited',
    Labels: { ...labels, 'com.docker.compose.service': 'database-init' },
  }
  assert.deepEqual(
    cleanupCandidates([
      ownTest,
      runningTest,
      otherTest,
      stoppedDatabase,
      helper,
      databaseInit,
    ]),
    [ownTest, helper, databaseInit],
  )
})

test('host ports must be distinct and stay within the requested range', async () => {
  const { readFile } = await import('node:fs/promises')
  const { parseEnv } = await import('node:util')
  const values = parseEnv(
    await readFile(new URL('../.env.example', import.meta.url), 'utf8'),
  )
  validateHostPorts(values)
  assert.throws(
    () => validateHostPorts({ ...values, API_PORT: '3000' }),
    /38000/,
  )
  assert.throws(
    () => validateHostPorts({ ...values, API_PORT: values.WEB_PORT }),
    /reuse/,
  )
})
