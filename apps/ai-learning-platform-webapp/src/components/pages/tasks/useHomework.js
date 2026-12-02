import { useCallback, useEffect, useRef, useState } from 'react'
import { api } from '../../../lib/api.js'
export function useHomework(id, statusFilter = 'all', subjectFilter = 'all') {
  const [subjects, setSubjects] = useState([]),
    [total, setTotal] = useState(0),
    [submissionScore, setSubmissionScore] = useState(null)
  const listTicket = useRef(0)
  const [items, setItems] = useState([]),
    [stats, setStats] = useState(null),
    [hasMore, setHasMore] = useState(false),
    [page, setPage] = useState(1)
  const [task, setTask] = useState(null),
    [loading, setLoading] = useState(true),
    [opening, setOpening] = useState(false),
    [busy, setBusy] = useState(false),
    [error, setError] = useState(''),
    [notice, setNotice] = useState('')
  const eligible = items.filter(
    (item) =>
      (statusFilter === 'all' ||
        (statusFilter === 'overdue'
          ? item.isPastDue
          : item.status === statusFilter)) &&
      (subjectFilter === 'all' || item.subject === subjectFilter),
  )
  const resolvedId =
    (id && eligible.find((item) => item.id === id)?.id) || ''
  const active = useRef(null),
    pending = useRef(false),
    replay = useRef(null),
    controller = useRef(null),
    mounted = useRef(false)
  useEffect(() => {
    mounted.current = true
    return () => {
      mounted.current = false
      controller.current?.abort()
    }
  }, [])
  const refresh = useCallback(
    async (nextPage = 1) => {
      try {
        const ticket = ++listTicket.current
        const query = new URLSearchParams({ page: String(nextPage) })
        if (statusFilter !== 'all') query.set('status', statusFilter)
        if (subjectFilter !== 'all') query.set('subject', subjectFilter)
        const data = await api('/tasks?' + query)
        if (ticket !== listTicket.current) return
        if (!mounted.current) return
        setItems((rows) =>
          nextPage === 1
            ? data.items
            : [
                ...rows,
                ...data.items.filter((t) => !rows.some((r) => r.id === t.id)),
              ],
        )
        setStats(data.stats)
        setSubjects((data.performanceBySubject || []).map((row) => row.subject))
        setTotal(data.total ?? data.stats.total)
        setPage(nextPage)
        setHasMore(data.hasMore)
      } catch (e) {
        if (mounted.current) setError(e.message)
      } finally {
        if (mounted.current) setLoading(false)
      }
    },
    [statusFilter, subjectFilter],
  )
  useEffect(() => {
    refresh()
    const update = () => refresh()
    window.addEventListener('homework-updated', update)
    return () => window.removeEventListener('homework-updated', update)
  }, [refresh])
  const open = useCallback(async (taskId) => {
    controller.current?.abort()
    const abort = new AbortController()
    controller.current = abort
    active.current = taskId
    setOpening(true)
    setTask(null)
    setError('')
    setNotice('')
    try {
      const data = await api(`/tasks/${taskId}/open`, {
        method: 'POST',
        body: {},
        headers: { 'X-Workspace-Page': 'tasks' },
        signal: AbortSignal.any([abort.signal, AbortSignal.timeout(20000)]),
      })
      if (!abort.signal.aborted && mounted.current) setTask(data)
    } catch (e) {
      if (!abort.signal.aborted && mounted.current) setError(e.message)
    } finally {
      if (!abort.signal.aborted && mounted.current) setOpening(false)
    }
  }, [])
  useEffect(() => {
    if (resolvedId) open(resolvedId)
    else {
      controller.current?.abort()
      active.current = null
      setTask(null)
      setOpening(false)
    }
  }, [resolvedId, open])
  useEffect(() => {
    if (task?.status !== 'grading') return
    const timer = setInterval(() => open(task.id), 5000)
    return () => clearInterval(timer)
  }, [task?.status, task?.id, open])
  const update = (patch) => {
    if (!pending.current) {
      setTask((previous) => (previous ? { ...previous, ...patch } : previous))
      setNotice('Unsaved changes - save your draft before leaving.')
    }
  }
  const updateAnswer = (questionId, patch) => {
    if (pending.current) return
    setTask((previous) =>
      previous
        ? {
            ...previous,
            answers: previous.answers.map((answer) =>
              answer.questionId === questionId
                ? { ...answer, ...patch }
                : answer,
            ),
          }
        : previous,
    )
    setNotice('Unsaved changes - save your draft before leaving.')
  }
  const save = async (submit = false) => {
    if (!task || pending.current) return
    pending.current = true
    setBusy(true)
    setError('')
    setNotice('')
    const payload = {
      version: task.version,
      answers: task.answers,
      confidence: task.confidence,
    }
    const signature = JSON.stringify([task.id, payload])
    if (submit)
      payload.requestId =
        replay.current?.signature === signature
          ? replay.current.id
          : crypto.randomUUID()
    const abort = new AbortController()
    controller.current = abort
    try {
      const result = await api(
        `/tasks/${task.id}/${submit ? 'submit' : 'draft'}`,
        {
          method: 'POST',
          body: payload,
          headers: {
            'X-Workspace-Page': 'tasks',
            'X-Task-Access': task.accessToken,
          },
          signal: AbortSignal.any([
            abort.signal,
            AbortSignal.timeout(submit ? 105000 : 20000),
          ]),
        },
      )
      if (!mounted.current) return
      if (submit) {
        setSubmissionScore(result.score)
        await open(task.id)
        window.dispatchEvent(new Event('homework-updated'))
      } else {
        setTask((previous) => ({
          ...previous,
          status: 'draft',
          version: result.version,
        }))
        setNotice('Draft saved securely in-app')
      }
      replay.current = null
      await refresh()
    } catch (e) {
      if (mounted.current) {
        if (submit) replay.current = { signature, id: payload.requestId }
        setError(
          e.message +
            ' Reopen the task to refresh its saved state before retrying.',
        )
      }
    } finally {
      pending.current = false
      if (mounted.current) setBusy(false)
    }
  }
  return {
    subjects,
    total,
    submissionScore,
    items,
    stats,
    task,
    loading,
    opening,
    busy,
    error,
    notice,
    hasMore,
    refresh,
    loadMore: () => refresh(page + 1),
    reopen: () => resolvedId && open(resolvedId),
    update,
    updateAnswer,
    save,
  }
}
