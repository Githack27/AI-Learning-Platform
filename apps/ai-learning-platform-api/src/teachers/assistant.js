import { randomUUID } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { z } from 'zod'
import { maxMarks, taskContent } from './tasks/contracts.js'
import { listTeacherTasks } from './tasks/service.js'
import { sql } from 'drizzle-orm'

export const teacherInstructions = readFileSync(
  new URL('./skills/teaching-assistant.md', import.meta.url),
  'utf8',
)
const proposedTask = taskContent.extend({
  max_marks: maxMarks.default(100),
  standard_id: z.number().int().positive().nullable(),
})
const output = z.discriminatedUnion('action', [
  z.strictObject({
    action: z.literal('reply'),
    message: z.string().trim().min(1).max(60000),
  }),
  proposedTask.extend({ action: z.literal('draft') }),
  z.strictObject({
    action: z.literal('drafts'),
    tasks: z.array(proposedTask).min(1).max(10),
  }),
])
export function readTeacherReply(text, standards, turnId) {
  try {
    const result = output.parse(JSON.parse(text))
    if (result.action === 'reply')
      return { message: result.message, drafts: [] }
    const tasks = result.action === 'drafts' ? result.tasks : [result]
    const drafts = tasks.map(({ title, instructions, standard_id, max_marks }, index) => {
      if (standard_id != null && !standards.some((s) => s.id === standard_id))
        throw Error('Unknown standard')
      return {
        id: index === 0 ? turnId : randomUUID(),
        title,
        instructions,
        standard_id,
        max_marks,
        due_at: null,
      }
    })
    const message =
      drafts.length === 1
        ? `Saved "${drafts[0].title}" as a draft in Tasks.`
        : `Saved ${drafts.length} drafts in Tasks: ${drafts.map((task) => task.title).join(', ')}.`
    return {
      drafts,
      message:
        message + ' Review the questions and audience before publishing.',
    }
  } catch {
    throw Object.assign(
      new Error(
        'The model returned an incomplete or invalid teacher response. Please retry.',
      ),
      { statusCode: 502, safeToExpose: true },
    )
  }
}
export async function teachingContext(db, id) {
  const [tasks, standards] = await Promise.all([
    listTeacherTasks(db, id, 1),
    db.execute(
      sql`SELECT id,name FROM school_classes WHERE is_active ORDER BY sort_order`,
    ),
  ])
  return {
    tasks: {
      items: tasks.items.map(({ title, owned, published_at, standard, max_marks }) => ({
        title,
        owned,
        published_at,
        standard,
        max_marks,
      })),
      hasMore: tasks.hasMore,
    },
    standards,
  }
}
