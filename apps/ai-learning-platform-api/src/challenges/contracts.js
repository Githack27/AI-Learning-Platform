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

export const hintSchema = z
  .object({ reply: z.string().trim().min(1).max(2400) })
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
