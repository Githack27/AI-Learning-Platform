import { useCallback, useEffect, useRef, useState } from 'react'
import { api } from '../../../lib/api.js'
export function useHomework(selection, statusFilter = 'all', subjectFilter = 'all') {
  const [subjects, setSubjects] = useState([]),
    [total, setTotal] = useState(0),
    [submissionScore, setSubmissionScore] = useState(null)
  const listTicket = useRef(0)
  const loadedPages = useRef(1)
  const [listError, setListError] = useState('')
  const [items, setItems] = useState([]),
    [stats, setStats] = useState(null),
    [hasMore, setHasMore] = useState(false)
  const [task, setTask] = useState(null),
    [loading, setLoading] = useState(true),
    [opening, setOpening] = useState(false),
    [busy, setBusy] = useState(false),
    [error, setError] = useState(''),
    [notice, setNotice] = useState('')
  const resolvedId = selection?.source === 'tutor' &&
    items.some((item) => item.source === 'tutor' && item.id === selection.id)
    ? selection.id : ''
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
    async (append = false) => {
      const ticket = ++listTicket.current
      const first = append ? loadedPages.current + 1 : 1
      const last = append ? first : loadedPages.current
      try {
        let data
        const received = []
        for (let page = first; page <= last; page++) {
          const query = new URLSearchParams({ page: String(page) })
          if (statusFilter !== 'all') query.set('status', statusFilter)
          if (subjectFilter !== 'all') query.set('subject', subjectFilter)
          data = await api('/tasks?' + query)
          if (ticket !== listTicket.current || !mounted.current) return
          received.push(...data.items)
          if (!data.hasMore || page === last) {
            loadedPages.current = page
            break
          }
        }
        setItems((rows) => {
          const combined = append ? [...rows, ...received] : received
          return [...new Map(combined.map(item => [`${item.source}:${item.id}`, item])).values()]
        })
        setStats(data.stats)
        setSubjects((data.performanceBySubject || []).map((row) => row.subject))
        setTotal(data.total ?? data.stats.total)
        setHasMore(data.hasMore)
        setListError('')
      } catch (e) {
        if (mounted.current && ticket === listTicket.current) {
          if (e.status === 401 || e.status === 403) {
            setItems([])
            setStats(null)
            setSubjects([])
            setHasMore(false)
          }
          setListError(e.message)
        }
      } finally {
        if (mounted.current && ticket === listTicket.current) setLoading(false)
      }
    },
    [statusFilter, subjectFilter],
  )
  useEffect(() => {
    loadedPages.current = 1
    setItems([])
    setHasMore(false)
    setLoading(true)
    refresh()
    const update = () => refresh()
    const visibleUpdate = () => { if (!document.hidden) update() }
    const timer = setInterval(visibleUpdate, 30000)
    window.addEventListener('homework-updated', update)
    window.addEventListener('focus', visibleUpdate)
    document.addEventListener('visibilitychange', visibleUpdate)
    return () => {
      listTicket.current++
      clearInterval(timer)
      window.removeEventListener('homework-updated', update)
      window.removeEventListener('focus', visibleUpdate)
      document.removeEventListener('visibilitychange', visibleUpdate)
    }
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
    error: listError || error,
    notice,
    hasMore,
    refresh,
    loadMore: () => refresh(true),
    reopen: () => resolvedId && open(resolvedId),
    update,
    updateAnswer,
    save,
  }
}
