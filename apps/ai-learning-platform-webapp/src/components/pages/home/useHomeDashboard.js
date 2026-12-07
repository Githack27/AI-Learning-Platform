import { useCallback, useEffect, useState } from 'react'
import { api } from '../../../lib/api.js'
import { readUnsavedNote } from '../notes/notesStorage.js'

const SHORT_DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']

function toIstDayKey(date = new Date()) {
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

function addDays(dayKey, delta) {
  const [y, m, d] = dayKey.split('-').map(Number)
  return new Date(Date.UTC(y, m - 1, d + delta)).toISOString().slice(0, 10)
}

export function buildEmptyActivityWeek(now = new Date()) {
  const todayKey = toIstDayKey(now)
  const [y, m, d] = todayKey.split('-').map(Number)
  const utcDay = new Date(Date.UTC(y, m - 1, d)).getUTCDay()
  const mondayKey = addDays(todayKey, utcDay === 0 ? -6 : 1 - utcDay)
  const week = Array.from({ length: 7 }, (_, index) => {
    const date = addDays(mondayKey, index)
    const dayIndex = new Date(date + 'T00:00:00Z').getUTCDay()
    return {
      date,
      weekday: SHORT_DAYS[dayIndex],
      shortLabel: SHORT_DAYS[dayIndex].slice(0, 1),
      isToday: date === todayKey,
      isFuture: date > todayKey,
      active: false,
      count: 0,
      categories: {
        chat: 0,
        puzzle: 0,
      },
    }
  })
  return {
    today: todayKey,
    streakDays: 0,
    activeDaysThisWeek: 0,
    week,
  }
}

export function useHomeDashboard(userId) {
  const [state, setState] = useState(() => ({
    puzzleActive: false,
    pendingTasks: [],
    pendingAssessments: [],
    unsavedNote: readUnsavedNote(userId),
    activity: null,
    quizId: null,
  }))

  const syncLocalNotes = useCallback(() => {
    setState((prev) => ({
      ...prev,
      unsavedNote: readUnsavedNote(userId),
    }))
  }, [userId])

  useEffect(() => {
    let mounted = true
    let latestSeq = 0
    const controller = new AbortController()

    const fetchAll = () => {
      const seq = ++latestSeq
      const signal = AbortSignal.any([
        controller.signal,
        AbortSignal.timeout(15000),
      ])

      Promise.allSettled([
        api('/puzzles/daily', { signal }),
        api('/tasks', { signal }),
        api('/assessments', { signal }),
        api('/notes', { signal }),
        api('/activity', { signal }),
        api('/quizzes', { signal }),
      ]).then(
        ([
          puzzleRes,
          tasksRes,
          assessmentsRes,
          _notesRes,
          activityRes,
          quizRes,
        ]) => {
          if (!mounted || controller.signal.aborted || seq !== latestSeq) return

          const puzzleData =
            puzzleRes.status === 'fulfilled' ? puzzleRes.value : null
          const taskOverview = tasksRes.status === 'fulfilled' ? tasksRes.value : null
          const pendingTasks = taskOverview?.pendingItems ??
            taskOverview?.items?.filter(item => item.status !== 'submitted')
          const assessmentItems =
            assessmentsRes.status === 'fulfilled' &&
            Array.isArray(assessmentsRes.value?.items)
              ? assessmentsRes.value.items
              : null
          const hasActivity =
            activityRes.status === 'fulfilled' &&
            Array.isArray(activityRes.value?.week)

          setState((prev) => ({
            puzzleActive:
              puzzleRes.status === 'fulfilled'
                ? puzzleData?.progress?.status === 'IN_PROGRESS'
                : prev.puzzleActive,
            pendingTasks: pendingTasks ?? prev.pendingTasks,
            pendingTaskCount: taskOverview?.stats?.pending ?? pendingTasks?.length ?? prev.pendingTaskCount,
            pendingAssessments: assessmentItems
              ? assessmentItems
                  .filter((item) => item.status !== 'submitted')
                  .map((item) => ({
                    ...item,
                    dueLabel:
                      item.dueLabel ||
                      (item.dueAt
                        ? new Date(item.dueAt).toLocaleDateString('en-IN', {
                            timeZone: 'Asia/Kolkata',
                          })
                        : ''),
                  }))
              : prev.pendingAssessments,
            quizId:
              quizRes.status === 'fulfilled'
                ? quizRes.value.attempt?.quizId || quizRes.value.quiz?.id
                : null,
            unsavedNote: readUnsavedNote(userId),
            activity: hasActivity ? activityRes.value : prev.activity,
          }))
        },
      )
    }

    fetchAll()

    const onVisibility = () => {
      if (document.visibilityState === 'visible') fetchAll()
    }

    window.addEventListener('quiz-updated', fetchAll)
    window.addEventListener('school-group-updated', fetchAll)
    window.addEventListener('activity-updated', fetchAll)
    window.addEventListener('daily-puzzle-updated', fetchAll)
    window.addEventListener('homework-updated', fetchAll)
    window.addEventListener('assessments-updated', fetchAll)
    // Scratchpad events fire on every keystroke; they only need a local sync.
    window.addEventListener('notes-updated', syncLocalNotes)
    window.addEventListener('focus', fetchAll)
    document.addEventListener('visibilitychange', onVisibility)

    return () => {
      mounted = false
      controller.abort()
      window.removeEventListener('quiz-updated', fetchAll)
      window.removeEventListener('school-group-updated', fetchAll)
      window.removeEventListener('activity-updated', fetchAll)
      window.removeEventListener('daily-puzzle-updated', fetchAll)
      window.removeEventListener('homework-updated', fetchAll)
      window.removeEventListener('assessments-updated', fetchAll)
      window.removeEventListener('notes-updated', syncLocalNotes)
      window.removeEventListener('focus', fetchAll)
      document.removeEventListener('visibilitychange', onVisibility)
    }
  }, [syncLocalNotes, userId])

  return state
}
