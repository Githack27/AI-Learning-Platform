import { useCallback, useEffect, useRef, useState } from 'react'
import { api } from '../../../lib/api.js'
export function useAssessments() {
  const [assessments, setAssessments] = useState([]),
    [busy, setBusy] = useState(false),
    [error, setError] = useState('')
  const live = useRef(true),
    uploading = useRef(false),
    selected = useRef(null)
  const refresh = useCallback(async () => {
    try {
      const data = await api('/assessments')
      const detail = selected.current
        ? await api('/assessments/' + selected.current)
        : null
      if (detail)
        data.items = data.items.map((item) =>
          item.id === detail.id ? detail : item,
        )
      if (live.current)
        setAssessments((old) =>
          data.items.map((item) => ({
            ...item,
            stagedPdf: old.find((a) => a.id === item.id)?.stagedPdf || null,
            dueLabel: new Date(item.dueAt).toLocaleDateString('en-IN', {
              timeZone: 'Asia/Kolkata',
            }),
            submittedAt: item.submittedAt
              ? new Date(item.submittedAt).toLocaleString('en-IN', {
                  timeZone: 'Asia/Kolkata',
                })
              : null,
          })),
        )
    } catch (e) {
      if (live.current) setError(e.message)
    }
  }, [])
  useEffect(() => {
    live.current = true
    refresh()
    const timer = setInterval(() => {
      if (document.visibilityState === 'visible') refresh()
    }, 8000)
    window.addEventListener('assessments-updated', refresh)
    return () => {
      live.current = false
      clearInterval(timer)
      window.removeEventListener('assessments-updated', refresh)
    }
  }, [refresh])
  const update = (id, patch) =>
    setAssessments((rows) =>
      rows.map((a) => (a.id === id ? { ...a, ...patch } : a)),
    )
  const open = async (id) => {
    try {
      selected.current = id
      await refresh()
    } catch (e) {
      setError(e.message)
    }
  }
  const attach = (id, file) => {
    setError('')
    update(id, { stagedPdf: { ...file, requestId: crypto.randomUUID() } })
  }
  const clear = (id) => update(id, { stagedPdf: null })
  const submit = async (id) => {
    const scan = assessments.find((a) => a.id === id)?.stagedPdf
    if (!scan || uploading.current) return
    uploading.current = true
    setBusy(true)
    setError('')
    try {
      const response = await fetch(`/api/assessments/${id}/submissions`, {
        method: 'POST',
        credentials: 'same-origin',
        signal: AbortSignal.timeout(90000),
        headers: {
          'Content-Type': 'application/pdf',
          'X-CSRF-Protection': '1',
          'X-Filename': encodeURIComponent(scan.name),
          'X-Request-Id': scan.requestId,
        },
        body: scan.file,
      })
      const data = await response.json()
      if (!response.ok)
        throw Error(data.message || 'Upload failed. Please retry.')
      update(id, { stagedPdf: null })
      await refresh()
      window.dispatchEvent(new Event('assessments-updated'))
    } catch (e) {
      if (live.current) setError(e.message)
    } finally {
      uploading.current = false
      if (live.current) setBusy(false)
    }
  }
  return { assessments, busy, error, open, attach, clear, submit, refresh }
}
