import { readFileSync } from 'node:fs'
import { lessonCaptureSchema } from './memory-contracts.js'
import { completion, countTokens, gatewayModel } from './gateway.js'
import { decisionSchema } from '../homework/contracts.js'
import { designSchema, estimateSchema, hintSchema } from '../challenges/contracts.js'
import { examDecision } from '../exams/contracts.js'
import { outlineSchema } from '../exams/outline.js'
import {
  chapterPlanSchema,
  learningEvidenceSchema,
  assessmentPaperSchema,
  assessmentGradeSchema,
} from '../assessments/contracts.js'

// Load trusted, allowlisted prompts once per process. Markdown is sent as text,
// never evaluated. Missing or empty skill files fail startup instead of falling back.
function defineSkill(file, schema, maxTokens, minTokens = 1500) {
  const instructions = readFileSync(
    new URL('./Skills/' + file, import.meta.url),
    'utf8',
  ).trim()
  if (!instructions) throw Error(`Skill instructions are empty: ${file}`)
  return Object.freeze({ file, schema, instructions, maxTokens, minTokens })
}
export const skills = Object.freeze({
  coding_generate: defineSkill('coding_generate.md', designSchema, 2000, 450),
  coding_evaluate: defineSkill('coding_evaluate.md', estimateSchema, 320, 80),
  coding_hint: defineSkill('coding_hint.md', hintSchema, 280, 100),
  exam_outline: defineSkill('exam_outline.md', outlineSchema, 7500),
  exam_create: defineSkill('exam_create.md', examDecision, 9000),
  lesson_capture: defineSkill(
    'lesson_capture.md',
    lessonCaptureSchema,
    4000,
    500,
  ),
  homework: defineSkill('homework.md', decisionSchema, 6000),
  chapter_plan: defineSkill('chapter_plan.md', chapterPlanSchema, 6000),
  chapter_progress: defineSkill(
    'chapter_progress.md',
    learningEvidenceSchema,
    4000,
  ),
  assessment_create: defineSkill(
    'assessment_create.md',
    assessmentPaperSchema,
    14000,
  ),
  assessment_grade: defineSkill(
    'assessment_grade.md',
    assessmentGradeSchema,
    14000,
  ),
})
export async function runSkill(
  name,
  { credentials, input, fetcher = fetch, signal },
) {
  if (!Object.hasOwn(skills, name)) throw Error('Unknown learning skill.')
  const skill = skills[name]
  const messages = [
    { role: 'system', content: skill.instructions },
    { role: 'user', content: JSON.stringify(input) },
  ]
  const inputTokens = await countTokens(
    gatewayModel(credentials),
    messages,
    fetcher,
    signal,
  )
  const maxTokens = Math.min(
    skill.maxTokens,
    credentials.model.outputLimit || skill.maxTokens,
    (credentials.model.contextWindow || 32768) - inputTokens - 256,
  )
  if (maxTokens < (skill.minTokens || 1500))
    throw Error('Insufficient context for learning skill.')
  const result = await completion(
    { ...credentials, memory: undefined },
    messages,
    { fetcher, signal, json: true, maxTokens },
  )
  if (result.finishReason !== 'stop')
    throw Error('Learning skill output was incomplete.')
  return {
    value: skill.schema.parse(JSON.parse(result.text)),
    telemetry: {
      skill: name,
      model: result.model,
      usage: result.usage,
      cost: result.cost,
    },
  }
}
