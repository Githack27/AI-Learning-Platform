import { useCallback, useEffect, useRef, useState } from 'react'
import { api } from '../../../lib/api.js'
export function useChallenges() {
  const [data, setData] = useState(null),
    [error, setError] = useState('')
  const sequence = useRef(0)
  const refresh = useCallback(async () => {
    const version = ++sequence.current
    try {
      const next = await api('/coding')
      if (version === sequence.current) {
        setData(next)
        setError('')
      }
    } catch (e) {
      if (version === sequence.current) setError(e.message)
    }
  }, [])
  const invalidate = useCallback(() => {
    sequence.current++
  }, [])
  useEffect(() => {
    const first = setTimeout(refresh, 0)
    window.addEventListener('focus', refresh)
    return () => {
      clearTimeout(first)
      window.removeEventListener('focus', refresh)
      invalidate()
    }
  }, [refresh, invalidate])
  useEffect(() => {
    const timer = setInterval(refresh, data?.items.length ? 60000 : 12000)
    return () => clearInterval(timer)
  }, [refresh, data?.items.length])
  return { data, error, refresh }
}
