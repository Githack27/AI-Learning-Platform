import { useCallback, useEffect, useState } from 'react'
import { api } from '../../../lib/api.js'

export function useClassTaskList(path) {
  const [page, setPage] = useState(1)
  const [revision, setRevision] = useState(0)
  const [data, setData] = useState({ items: [], hasMore: false })
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(true)
  const refresh = useCallback(() => setRevision((n) => n + 1), [])
  useEffect(() => {
    const controller = new AbortController()
    setLoading(true)
    api(path + '?page=' + page, { signal: controller.signal })
      .then((result) => {
        if (controller.signal.aborted) return
        setData({
          items: result?.items ?? [],
          hasMore: result?.hasMore ?? false,
        })
        setError('')
      })
      .catch((e) => {
        if (!controller.signal.aborted) {
          if (e.status === 401 || e.status === 403)
            setData({ items: [], hasMore: false })
          setError(e.message)
        }
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false)
      })
    return () => controller.abort()
  }, [path, page, revision])
  useEffect(() => {
    const visibleRefresh = () => {
      if (!document.hidden) refresh()
    }
    const timer = setInterval(visibleRefresh, 30000)
    window.addEventListener('focus', visibleRefresh)
    window.addEventListener('teacher-tasks-updated', refresh)
    return () => {
      clearInterval(timer)
      window.removeEventListener('focus', visibleRefresh)
      window.removeEventListener('teacher-tasks-updated', refresh)
    }
  }, [refresh])
  return { ...data, page, setPage, refresh, error, loading }
}
