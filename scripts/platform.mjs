import { spawn } from 'node:child_process'
import { randomBytes } from 'node:crypto'
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { resolve } from 'node:path'
import { parseEnv } from 'node:util'

export const root = fileURLToPath(new URL('../', import.meta.url))
const serviceNames = new Set([
  'postgres',
  'redis',
  'migrate',
  'database-init',
  'api',
  'knowledge-worker',
  'webapp',
  'litellm',
  'ollama',
  'etcd',
  'minio',
  'milvus-volume-init',
  'milvus',
  'python',
  'code-runner',
])
const generatedKeys = new Set([
  'LITELLM_DB_PASSWORD',
  'REDIS_PASSWORD',
  'MINIO_ROOT_PASSWORD',
  'LITELLM_MASTER_KEY',
  'LITELLM_SALT_KEY',
  'LITELLM_UI_PASSWORD',
  'KNOWLEDGE_INTERNAL_TOKEN',
  'AI_CREDENTIALS_KEY',
])

const hostPortKeys = [
  'WEB_PORT',
  'API_PORT',
  'PYTHON_PORT',
  'APP_DB_PORT',
  'REDIS_PORT',
  'LITELLM_PORT',
  'OLLAMA_PORT',
  'MILVUS_PORT',
  'MILVUS_HEALTH_PORT',
  'ETCD_PORT',
  'MINIO_PORT',
  'MINIO_CONSOLE_PORT',
]
const testImages = new Set([
  'ed-api-test:local',
  'ed-webapp-test:local',
  'ed-python-test:local',
  'ai-learning-platform-api-test:latest',
  'ai-learning-platform-webapp-test:latest',
  'ai-learning-platform-python-test:latest',
])

export function validateHostPorts(environment) {
  const used = new Set()
  for (const key of hostPortKeys) {
    const value = Number(environment[key])
    if (!Number.isInteger(value) || value < 38000 || value > 39999)
      throw new Error(
        `${key} must be an integer in the 38000–39999 host port range.`,
      )
    if (used.has(value))
      throw new Error(`${key} must not reuse another service's host port.`)
    used.add(value)
  }
}

export function cleanupCandidates(containers) {
  const jobs = new Set([
    'migrate',
    'database-init',
    'milvus-volume-init',
    'api-test',
    'webapp-test',
    'python-test',
  ])
  return containers.filter((container) => {
    const labels =
      typeof container.Labels === 'string'
        ? Object.fromEntries(
            container.Labels.split(',').map((item) => {
              const i = item.indexOf('=')
              return [item.slice(0, i), item.slice(i + 1)]
            }),
          )
        : container.Labels || {}
    const stopped = /^(exited|created|dead)/i.test(
      container.State || container.Status || '',
    )
    return (
      stopped &&
      labels['com.docker.compose.project'] === 'ai-learning-platform' &&
      (jobs.has(labels['com.docker.compose.service']) ||
        String(labels['com.docker.compose.oneoff']).toLowerCase() === 'true')
    )
  })
}

// Never rotate saved values: the LiteLLM salt and database passwords must survive restarts.
export function fillEnvironment(
  template,
  current = '',
  random = () => randomBytes(32).toString('hex'),
) {
  const existing = parseEnv(current)
  const defaults = parseEnv(template)
  let output = current || template
  for (const [key, fallback] of Object.entries(defaults)) {
    const absent = !(key in existing)
    if (!absent && existing[key] !== 'GENERATE_ON_SETUP') continue
    const value = generatedKeys.has(key)
      ? `${key === 'LITELLM_MASTER_KEY' ? 'sk-' : ''}${random()}`
      : fallback
    const line = `${key}=${value}`
    const expression = new RegExp(`^${key}=.*$`, 'm')
    if (expression.test(output)) output = output.replace(expression, () => line)
    else output += `${output.endsWith('\n') ? '' : '\n'}${line}\n`
  }
  return output
}

async function ensureEnvironment() {
  const filename = resolve(root, '.env')
  const template = await readFile(resolve(root, '.env.example'), 'utf8')
  let current = ''
  try {
    current = await readFile(filename, 'utf8')
  } catch (error) {
    if (error.code !== 'ENOENT') throw error
  }
  const next = fillEnvironment(template, current)
  if (next !== current) {
    await writeFile(filename, next, { mode: 0o600 })
    console.log('Root .env configured; existing credentials preserved.')
  }
  return parseEnv(next)
}

export function composeArgs({
  core = false,
  development = false,
  gpu = false,
  debug = false,
  tools = false,
} = {}) {
  if (gpu && core)
    throw new Error('--gpu requires the full AI stack; remove --core.')
  const args = [
    'compose',
    '--project-name',
    'ai-learning-platform',
    '--env-file',
    resolve(root, '.env'),
    '-f',
    resolve(root, 'infrastructure/compose.yaml'),
  ]
  if (development)
    args.push('-f', resolve(root, 'infrastructure/compose.dev.yaml'))
  if (debug) args.push('-f', resolve(root, 'infrastructure/compose.debug.yaml'))
  if (gpu) args.push('-f', resolve(root, 'infrastructure/compose.gpu.yaml'))
  if (!core) args.push('--profile', 'ai')
  if (tools) args.push('--profile', 'tools')
  return args
}

function run(command, args, env, { capture = false } = {}) {
  return new Promise((fulfill, reject) => {
    let output = ''
    const child = spawn(command, args, {
      cwd: root,
      env: { ...process.env, ...env },
      stdio: capture ? ['ignore', 'pipe', 'inherit'] : 'inherit',
      shell: false,
      windowsHide: true,
    })
    if (capture)
      child.stdout.on('data', (chunk) => {
        output += chunk
      })
    child.on('error', (error) =>
      reject(
        new Error(
          `Cannot run ${command}. Check that Docker Desktop is running and the command is installed.`,
          { cause: error },
        ),
      ),
    )
    child.on('exit', (code, signal) => {
      if (code === 0 || signal === 'SIGINT') fulfill(output)
      else reject(new Error(`${command} failed (exit ${code ?? signal}).`))
    })
  })
}

async function cleanupProject({ images = true } = {}) {
  const raw = await run(
    'docker',
    [
      'ps',
      '-a',
      '--filter',
      'label=com.docker.compose.project=ai-learning-platform',
      '--format',
      '{{json .}}',
    ],
    undefined,
    { capture: true },
  )
  const containers = raw.trim()
    ? raw
        .trim()
        .split(/\r?\n/)
        .map((line) => JSON.parse(line))
    : []
  const candidates = cleanupCandidates(containers)
  if (candidates.length) {
    await run('docker', ['rm', ...candidates.map((container) => container.ID)])
    console.log(
      `Removed ${candidates.length} completed project helper/test container(s).`,
    )
  }
  if (images) {
    const tags = await run(
      'docker',
      ['image', 'ls', '--format', '{{.Repository}}:{{.Tag}}'],
      undefined,
      { capture: true },
    )
    const unused = tags
      .trim()
      .split(/\r?\n/)
      .filter(
        (tag) =>
          testImages.has(tag) &&
          !containers.some(
            (container) =>
              !candidates.includes(container) && container.Image === tag,
          ),
      )
    if (unused.length) await run('docker', ['image', 'rm', ...unused])
    await run('docker', [
      'image',
      'prune',
      '--force',
      '--filter',
      'label=com.docker.compose.project=ai-learning-platform',
    ])
  }
  console.log('Project cleanup complete; service data volumes preserved.')
}

export async function main(argv = process.argv.slice(2)) {
  const [command, ...parameters] = argv
  const known = [
    'setup',
    'dev',
    'start',
    'stop',
    'down',
    'logs',
    'status',
    'cleanup',
    'build',
    'check',
    'test',
    'db:setup',
    'db:sync-boards',
    'models:pull',
  ]
  if (!known.includes(command))
    throw new Error(`Unknown command. Choose: ${known.join(', ')}`)
  const flags = parameters.filter((v) => v.startsWith('--'))
  for (const flag of flags)
    if (!['--core', '--gpu', '--debug'].includes(flag))
      throw new Error(`Unsupported flag: ${flag}`)
  const positional = parameters.filter((v) => !v.startsWith('--'))
  const mode = {
    core: flags.includes('--core'),
    development: command === 'dev',
    gpu: flags.includes('--gpu'),
    debug: flags.includes('--debug'),
    tools: command === 'test' || command === 'check',
  }
  if (positional.length && !['logs', 'models:pull'].includes(command))
    throw new Error('This command does not accept positional arguments.')
  const env = await ensureEnvironment()
  if (['setup', 'dev', 'start'].includes(command))
    await mkdir(resolve(root, 'data/notes'), { recursive: true, mode: 0o700 })
  validateHostPorts({ ...env, ...process.env })
  const compose = (args, settings = mode) =>
    run('docker', [...composeArgs(settings), ...args], {
      COMPOSE_PARALLEL_LIMIT: env.COMPOSE_PARALLEL_LIMIT || '3',
    })

  if (command === 'setup') {
    await compose(['config', '--quiet'], { core: false, tools: true })
    console.log(
      'Configuration ready. Run npm run dev to start the complete platform.',
    )
  } else if (command === 'dev' || command === 'start') {
    await compose([
      'up',
      '--detach',
      '--build',
      '--wait',
      '--wait-timeout',
      '360',
    ])
    if (
      !mode.core &&
      (env.KNOWLEDGE_EMBEDDING_MODEL || 'local-embedding') === 'local-embedding'
    ) {
      const embedding = (
        env.OLLAMA_EMBEDDING_MODEL || 'ollama/nomic-embed-text'
      ).replace(/^ollama\//, '')
      if (!/^[a-zA-Z0-9][a-zA-Z0-9._/:@-]*$/.test(embedding))
        throw new Error('Invalid Ollama embedding model name.')
      try {
        await run(
          'docker',
          [
            ...composeArgs(mode),
            'exec',
            '-T',
            'ollama',
            'ollama',
            'show',
            embedding,
          ],
          {},
          { capture: true },
        )
      } catch {
        console.log('Installing the local textbook embedding model.')
        await compose(['exec', '-T', 'ollama', 'ollama', 'pull', embedding])
      }
    }
    await cleanupProject({ images: false })
    console.log(
      `Platform ready at ${env.APP_ORIGIN}. Use npm run logs to follow logs; npm run stop preserves data.`,
    )
    if (!mode.core)
      console.log(
        `LiteLLM: http://127.0.0.1:${env.LITELLM_PORT || 38400}/ui. Pull a model separately with npm run models:pull -- llama3.2:3b.`,
      )
  } else if (command === 'check') {
    for (const settings of [
      { tools: true },
      { tools: true, development: true },
      { tools: true, development: true, gpu: true, debug: true },
    ])
      await compose(['config', '--quiet'], settings)
    console.log(
      'Base, development, GPU, debug and test Compose configurations are valid.',
    )
  } else if (command === 'test') {
    try {
      await run(process.execPath, ['--test', 'scripts/platform.test.mjs'])
      await cleanupProject({ images: false })
      for (const service of ['webapp-test', 'api-test', 'python-test'])
        await compose(
          ['run', '--rm', '--name', `ed-${service}`, '--build', service],
          { core: true, tools: true },
        )
    } finally {
      await cleanupProject()
    }
  } else if (command === 'cleanup') {
    await cleanupProject()
  } else if (command === 'build') {
    await compose(['build'])
  } else if (command === 'stop' || command === 'down' || command === 'status') {
    await compose(
      command === 'status'
        ? ['ps', '--all']
        : command === 'down'
          ? ['down', '--remove-orphans']
          : ['stop'],
      { tools: true },
    )
  } else if (command === 'logs') {
    for (const name of positional)
      if (!serviceNames.has(name)) throw new Error(`Unknown service: ${name}`)
    await compose([
      'logs',
      '--follow',
      '--no-log-prefix',
      '--no-color',
      '--tail',
      '100',
      ...positional,
    ])
  } else if (command === 'models:pull') {
    if (
      positional.length !== 1 ||
      !/^[a-zA-Z0-9][a-zA-Z0-9._/:@-]*$/.test(positional[0])
    )
      throw new Error(
        'Provide one Ollama model name: npm run models:pull -- llama3.2:3b',
      )
    await compose(['up', '--detach', '--wait', 'ollama'], {
      core: false,
      gpu: mode.gpu,
    })
    await compose(['exec', '-T', 'ollama', 'ollama', 'pull', positional[0]])
  } else if (command === 'db:setup' || command === 'db:sync-boards') {
    await compose(
      [
        'run',
        '--rm',
        '--name',
        'ed-db-task',
        '--build',
        'migrate',
        'node',
        'src/db/manage.js',
        command === 'db:setup' ? 'setup' : 'boards',
      ],
      { core: true },
    )
  }
}

if (
  process.argv[1] &&
  pathToFileURL(resolve(process.argv[1])).href === import.meta.url
) {
  main().catch((error) => {
    console.error(error.message)
    process.exitCode = 1
  })
}
