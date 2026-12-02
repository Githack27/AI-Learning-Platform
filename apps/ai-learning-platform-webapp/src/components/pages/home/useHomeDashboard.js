import { useCallback, useEffect, useState } from 'react'
import { api } from '../../../lib/api.js'
import { readUnsavedNote } from '../notes/notesStorage.js'

const WEEKDAY_KEYS = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat']

function getStartOfWeekMs(now) {
  const start = new Date(now)
  const day = start.getDay()
  const diffToMonday = day === 0 ? -6 : 1 - day
  start.setDate(start.getDate() + diffToMonday)
  start.setHours(0, 0, 0, 0)
  return start.getTime()
}

function collectActiveWeekDays(puzzleData, taskItems, assessmentItems, notes) {
  const days = new Set()
  const now = new Date()
  const weekStartMs = getStartOfWeekMs(now)

  const addIfThisWeek = (value) => {
    if (!value) return
    const parsed = new Date(value)
    const time = parsed.getTime()
    if (!Number.isNaN(time) && time >= weekStartMs) {
      days.add(WEEKDAY_KEYS[parsed.getDay()])
    }
  }

  if (
    puzzleData?.progress?.status &&
    puzzleData.progress.status !== 'IN_PROGRESS'
  ) {
    if (puzzleData.day) {
      addIfThisWeek(`${puzzleData.day}T12:00:00+05:30`)
    } else {
      days.add(WEEKDAY_KEYS[now.getDay()])
    }
  }

  for (const task of taskItems) {
    if (task.status === 'submitted') {
      addIfThisWeek(task.submittedAt)
    }
  }

  for (const assessment of assessmentItems) {
    if (assessment.status === 'submitted') {
      addIfThisWeek(assessment.submittedAt)
    }
  }

  for (const note of notes) addIfThisWeek(note.updatedAt)

  return [...days]
}

export function useHomeDashboard(userId) {
  const [state, setState] = useState(() => ({
    puzzleActive: false,
    pendingTasks: [],
    pendingAssessments: [],
    unsavedNote: readUnsavedNote(userId),
    studyCadence: [],
  }))

  const syncLocalNotes = useCallback(() => {
    setState((prev) => ({
      ...prev,
      unsavedNote: readUnsavedNote(userId),
    }))
  }, [userId])

  useEffect(() => {
    let mounted = true
    const controller = new AbortController()

    const fetchAll = () => {
      const signal = AbortSignal.any([
        controller.signal,
        AbortSignal.timeout(15000),
      ])

      Promise.allSettled([
        api('/puzzles/daily', { signal }),
        api('/tasks', { signal }),
        api('/assessments', { signal }),
        api('/notes', { signal }),
      ]).then(([puzzleRes, tasksRes, assessmentsRes, notesRes]) => {
        if (!mounted || controller.signal.aborted) return

        const puzzleData =
          puzzleRes.status === 'fulfilled' ? puzzleRes.value : null
        const taskItems =
          tasksRes.status === 'fulfilled' &&
          Array.isArray(tasksRes.value?.items)
            ? tasksRes.value.items
            : []
        const assessmentItems =
          assessmentsRes.status === 'fulfilled' &&
          Array.isArray(assessmentsRes.value?.items)
            ? assessmentsRes.value.items
            : []

        const storedNotes =
          notesRes.status === 'fulfilled' ? notesRes.value.items : []
        const unsavedDraft = readUnsavedNote(userId)

        setState({
          puzzleActive: puzzleData?.progress?.status === 'IN_PROGRESS',
          pendingTasks: taskItems.filter((item) => item.status !== 'submitted'),
          pendingAssessments: assessmentItems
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
            })),
          unsavedNote: unsavedDraft,
          studyCadence: collectActiveWeekDays(
            puzzleData,
            taskItems,
            assessmentItems,
            storedNotes,
          ),
        })
      })
    }

    fetchAll()

    const onVisibility = () => {
      if (document.visibilityState === 'visible') fetchAll()
    }

    window.addEventListener('daily-puzzle-updated', fetchAll)
    window.addEventListener('homework-updated', fetchAll)
    window.addEventListener('assessments-updated', fetchAll)
    window.addEventListener('notes-updated', syncLocalNotes)
    window.addEventListener('focus', fetchAll)
    document.addEventListener('visibilitychange', onVisibility)

    return () => {
      mounted = false
      controller.abort()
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
