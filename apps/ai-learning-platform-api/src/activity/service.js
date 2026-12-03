import { sql } from 'drizzle-orm'

const IST_OFFSET_MS = 330 * 60 * 1000
const DAY_MS = 86400000
const SHORT_DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']

export function istDayKey(date = new Date()) {
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Asia/Kolkata',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(date)
  return ['year', 'month', 'day']
    .map((type) => parts.find((p) => p.type === type).value)
    .join('-')
}

function addDays(dayKey, deltaDays) {
  const [y, m, d] = dayKey.split('-').map(Number)
  return new Date(Date.UTC(y, m - 1, d + deltaDays)).toISOString().slice(0, 10)
}

function istWeekBounds(todayKey) {
  const [y, m, d] = todayKey.split('-').map(Number)
  const utcDay = new Date(Date.UTC(y, m - 1, d)).getUTCDay()
  const mondayOffset = utcDay === 0 ? -6 : 1 - utcDay
  const mondayKey = addDays(todayKey, mondayOffset)
  return {
    mondayKey,
    days: Array.from({ length: 7 }, (_, idx) => {
      const date = addDays(mondayKey, idx)
      const weekdayIdx = new Date(date + 'T00:00:00Z').getUTCDay()
      return {
        date,
        weekday: SHORT_DAYS[weekdayIdx],
        shortLabel: SHORT_DAYS[weekdayIdx].slice(0, 1),
      }
    }),
  }
}

function istDayStartIso(dayKey) {
  const [y, m, d] = dayKey.split('-').map(Number)
  return new Date(Date.UTC(y, m - 1, d) - IST_OFFSET_MS).toISOString()
}

const emptyCategories = () => ({ chat: 0, puzzle: 0 })

/**
 * Aggregates real learner daily activity in IST across completed chat turns
 * and daily puzzles.
 */
export async function getDailyActivity(db, userId, { now = new Date() } = {}) {
  const todayKey = istDayKey(now)
  const { days: weekDays } = istWeekBounds(todayKey)
  const lookbackKey = addDays(todayKey, -35)
  const lookbackIso = istDayStartIso(lookbackKey)

  const [chatRows, puzzleRows] = await Promise.all([
    db.execute(sql`
      SELECT (coalesce(t.completed_at, t.created_at) AT TIME ZONE 'Asia/Kolkata')::date::text AS day,
             count(*)::int AS count
      FROM chat_turns t
      JOIN chat_conversations c ON c.id = t.conversation_id
      WHERE c.user_id = ${userId}
        AND t.status = 'COMPLETE'
        AND coalesce(t.completed_at, t.created_at) >= ${lookbackIso}::timestamptz
      GROUP BY 1
    `),
    db.execute(sql`
      SELECT day::text AS day,
             count(*)::int AS count
      FROM daily_puzzle_progress
      WHERE user_id = ${userId}
        AND (status <> 'IN_PROGRESS' OR attempts > 0)
        AND day >= ${lookbackKey}::date
      GROUP BY 1
    `),
  ])

  const byDay = new Map()
  const addCategory = (rows, key) => {
    for (const row of rows) {
      if (!row?.day) continue
      const existing = byDay.get(row.day) || emptyCategories()
      existing[key] += Number(row.count || 0)
      byDay.set(row.day, existing)
    }
  }

  addCategory(chatRows, 'chat')
  addCategory(puzzleRows, 'puzzle')

  const isDayActive = (dayKey) => {
    const entry = byDay.get(dayKey)
    return Boolean(entry && entry.chat + entry.puzzle > 0)
  }

  let streakDays = 0
  let cursor = isDayActive(todayKey) ? todayKey : addDays(todayKey, -1)
  while (streakDays <= 35 && isDayActive(cursor)) {
    streakDays++
    const prevMs = Date.parse(cursor + 'T00:00:00Z') - DAY_MS
    cursor = new Date(prevMs).toISOString().slice(0, 10)
  }

  const week = weekDays.map((slot) => {
    const categories = byDay.get(slot.date) || emptyCategories()
    const count = categories.chat + categories.puzzle
    return {
      ...slot,
      isToday: slot.date === todayKey,
      isFuture: slot.date > todayKey,
      active: count > 0,
      count,
      categories,
    }
  })

  return {
    today: todayKey,
    streakDays,
    activeDaysThisWeek: week.filter((day) => day.active).length,
    week,
  }
}
