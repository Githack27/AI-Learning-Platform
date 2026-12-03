import { z } from 'zod'

const text = (max) => z.string().trim().min(1).max(max)
export const examDecision = z.discriminatedUnion('assign', [
  z.object({ assign: z.literal(false) }).strict(),
  z
    .object({
      assign: z.literal(true),
      title: text(150),
      minutes: z.number().int().min(10).max(120),
      questions: z
        .array(
          z
            .object({
              prompt: text(1800),
              markingGuide: text(1800),
              marks: z.number().int().min(1).max(20),
            })
            .strict(),
        )
        .min(3)
        .max(12),
    })
    .strict(),
])

export function eligibleMilestones({
  complete,
  total,
  inventoryKnown,
  verifiedTopics,
}) {
  const milestones = []
  if (inventoryKnown && total > 0 && complete * 2 >= total)
    milestones.push('HALF')
  if (inventoryKnown && total > 0 && complete === total) milestones.push('FULL')
  if (verifiedTopics >= 2 && !(inventoryKnown && complete === total))
    milestones.push('MONTHLY')
  return milestones
}

export const frameSchema = z
  .string()
  .min(128)
  .max(131072)
  .regex(/^[A-Za-z0-9+/]+={0,2}$/)
export const responseSchema = z
  .object({
    seq: z.number().int().positive().max(1000000),
    answers: z.array(z.string().max(10000)).max(12),
  })
  .strict()
export const browserSignals = [
  'left_room',
  'clipboard',
  'capture',
  'navigation',
]
export const cameraSignals = [
  'clear',
  'multiple_faces',
  'face_missing',
  'turned_away',
  'restricted_object',
]
