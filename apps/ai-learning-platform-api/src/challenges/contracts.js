import { z } from 'zod'
import { complexity, families, transforms, weeklySize } from './catalog.js'
export const designSchema = z
  .object({
    challenges: z
      .array(
        z
          .object({
            family: z.enum(Object.keys(families)),
            parameter: z.number().int().min(2).max(8),
            transform: z.enum(Object.keys(transforms)).default('identity'),
            title: z.string().trim().min(3).max(85),
            setting: z.string().trim().min(8).max(300),
          })
          .strict(),
      )
      .min(1)
      .max(weeklySize),
  })
  .strict()
export const estimateSchema = z
  .object({
    time: z.enum(complexity),
    space: z.enum(complexity),
    generalSolution: z.boolean(),
  })
  .strict()

export const hintQuestions = {
  contract:
    'In your own words, what does one input represent, and what should your program print?',
  trace:
    'What values does your program hold after the first two steps of a public sample?',
  assumption:
    'Which assumption in your reasoning comes from the statement, and which did you add yourself?',
  compare:
    'Can you work through a public sample on paper and compare it with your program one step at a time?',
  invariant: 'What should still be true after each step of your program?',
  resources:
    'As the input grows, which part of your program repeats work or keeps more data?',
  explain:
    'How would you describe what your current program does without using programming terms?',
  decompose: 'Which part of the statement can you already explain confidently?',
}
export const hintSchema = z
  .object({ focus: z.enum(Object.keys(hintQuestions)) })
  .strict()

export function mark(passed, total, assessment, targets) {
  const points = (actual, target) => {
    const rank = complexity.indexOf(actual)
    if (rank < 0 || actual === 'unknown') return 0
    return Math.max(0, 15 - 5 * Math.max(0, rank - complexity.indexOf(target)))
  }
  const fraction = passed / total
  const timePoints = assessment.generalSolution
    ? Math.round(fraction * points(assessment.time, targets.targetTime))
    : 0
  const spacePoints = assessment.generalSolution
    ? Math.round(fraction * points(assessment.space, targets.targetSpace))
    : 0
  return {
    solved: passed === total && assessment.generalSolution,
    score: Math.round(70 * fraction) + timePoints + spacePoints,
    timePoints,
    spacePoints,
  }
}
