import { randomUUID } from 'node:crypto'
import { sql } from 'drizzle-orm'
import { z } from 'zod'
import { unseal } from '../assistant/secrets.js'
import { runCodingSkill } from './model.js'
import { limitedJson } from '../assistant/providers.js'
import { complexity } from './catalog.js'
import { mark } from './contracts.js'

const evidenceSchema = z.object({
  compiled: z.boolean(),
  compileMessage: z.string().max(1800).optional(),
  passed: z.number().int().nonnegative(),
  total: z.number().int().min(1).max(16),
  runtimeMs: z.number().nonnegative(),
  peakKiB: z.number().nonnegative(),
  samples: z
    .array(
      z.object({
        actual: z.string().max(1600),
        passed: z.boolean(),
        status: z.string().max(30),
      }),
    )
    .max(2),
})
async function executeCases(
  job,
  code,
  paper,
  privateData,
  { codeFetcher = fetch, signal },
) {
  const sample = job.mode === 'run'
  const cases = sample
    ? paper.samples
    : [...paper.samples, ...privateData.tests]
  const response = await codeFetcher(
    (process.env.CODE_RUNNER_URL || 'http://code-runner:8000').replace(
      /\/$/,
      '',
    ) + '/internal/judge',
    {
      method: 'POST',
      headers: {
        Authorization: 'Bearer ' + process.env.KNOWLEDGE_INTERNAL_TOKEN,
        'Content-Type': 'application/json',
      },
      signal: AbortSignal.any([signal, AbortSignal.timeout(145000)]),
      body: JSON.stringify({
        code,
        language: job.language,
        cases,
        samples_only: sample,
      }),
    },
  )
  if (!response.ok)
    throw Object.assign(Error('Judge unavailable.'), {
      busy: response.status === 503 && (await response.text()).includes('busy'),
    })
  const evidence = evidenceSchema.parse(await limitedJson(response, 65536))
  if (
    evidence.total !== cases.length ||
    evidence.passed > cases.length ||
    (!sample && evidence.samples.length)
  )
    throw Error('Invalid judge response.')
  return evidence
}

export async function judgeNext(db, options) {
  const lease = randomUUID()
  const [job] =
    await db.execute(sql`UPDATE coding_attempts SET state='working',lease_token=${lease},available_at=now()+interval '7 minutes'
    WHERE id=(SELECT id FROM coding_attempts WHERE state IN ('queued','working') AND available_at<=now()
      ORDER BY available_at FOR UPDATE SKIP LOCKED LIMIT 1) RETURNING *`)
  if (!job) return false
  const owner = job.user_id
  try {
    const [row] = await db.execute(
      sql`SELECT public_problem,private_cipher FROM coding_challenges WHERE id=${job.challenge_id} AND user_id=${owner}`,
    )
    const privateData = JSON.parse(
      unseal(row.private_cipher, owner, 'coding-cases:' + job.challenge_id),
    )
    const source = unseal(job.source_cipher, owner, 'coding-source:' + job.id)
    let evidence = job.evidence
    if (!evidence) {
      evidence = await executeCases(
        job,
        source,
        row.public_problem,
        privateData,
        options,
      )
      const changed = await db.execute(
        sql`UPDATE coding_attempts SET evidence=${JSON.stringify(evidence)}::jsonb WHERE id=${job.id} AND lease_token=${lease} RETURNING id`,
      )
      if (!changed.length) return true
    }
    let estimate = { time: 'unknown', space: 'unknown', generalSolution: false }
    if (evidence.compiled) {
      const { value } = await runCodingSkill(db, owner, 'coding_evaluate', {
        fetcher: options.fetcher,
        signal: options.signal,
        input: {
          problem: row.public_problem,
          language: job.language,
          source,
          labels: complexity,
          execution: {
            passed: evidence.passed,
            total: evidence.total,
            runtimeMs: evidence.runtimeMs,
            peakKiB: evidence.peakKiB,
          },
        },
      })
      estimate = value
    }
    const submission = job.mode === 'submit',
      grade = mark(evidence.passed, evidence.total, estimate, privateData)
    const result = {
      time: estimate.time,
      space: estimate.space,
      runtimeMs: evidence.runtimeMs,
      peakKiB: evidence.peakKiB,
      ...(evidence.compileMessage
        ? { compileMessage: evidence.compileMessage }
        : {}),
      ...(submission
        ? grade
        : {
            samples: evidence.samples,
            passed: evidence.passed,
            total: evidence.total,
          }),
    }
    await db.transaction(async (tx) => {
      const updated =
        await tx.execute(sql`UPDATE coding_attempts SET state='done',result=${JSON.stringify(result)}::jsonb,
        lease_token=null,source_cipher=null,evidence=null WHERE id=${job.id} AND lease_token=${lease} RETURNING id`)
      if (!updated.length) return
      await tx.execute(sql`INSERT INTO coding_progress(user_id,challenge_id,runs,submissions,solved,best_score,best_time_points,best_space_points)
        VALUES(${owner},${job.challenge_id},${submission ? 0 : 1},${submission ? 1 : 0},${submission && grade.solved},${submission ? grade.score : 0},
        ${submission ? grade.timePoints : 0},${submission ? grade.spacePoints : 0})
        ON CONFLICT(user_id,challenge_id) DO UPDATE SET runs=coding_progress.runs+excluded.runs,
        submissions=coding_progress.submissions+excluded.submissions,solved=coding_progress.solved OR excluded.solved,
        best_score=greatest(coding_progress.best_score,excluded.best_score),
        best_time_points=greatest(coding_progress.best_time_points,excluded.best_time_points),
        best_space_points=greatest(coding_progress.best_space_points,excluded.best_space_points),updated_at=now()`)
    })
  } catch (error) {
    const retry = error.busy || job.failures < 3 || options.signal.aborted
    await db.execute(sql`UPDATE coding_attempts SET state=${retry ? 'queued' : 'error'},lease_token=null,
      source_cipher=CASE WHEN ${retry}::boolean THEN source_cipher END,
      failures=failures+${error.busy || options.signal.aborted ? 0 : 1},available_at=now()+make_interval(secs=>${error.busy ? 3 : 5 * (1 + job.failures)})
      WHERE id=${job.id} AND lease_token=${lease}`)
    throw error
  }
  return true
}
