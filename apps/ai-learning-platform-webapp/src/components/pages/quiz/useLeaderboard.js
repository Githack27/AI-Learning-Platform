import { useEffect, useState } from 'react'
import { api } from '../../../lib/api.js'
export function useLeaderboard(quizId, enabled = true) {
  const [board, setBoard] = useState(null),
    [live, setLive] = useState(false)
  useEffect(() => {
    if (!quizId || !enabled) return
    let current = true
    const controller = new AbortController()
    const refresh = () =>
      api(`/quizzes/${quizId}/leaderboard`, { signal: controller.signal })
        .then((value) => {
          if (current) setBoard(value)
        })
        .catch(() => {})
    void refresh()
    const events = new EventSource(`/api/quizzes/${quizId}/events`)
    events.addEventListener('leaderboard', (event) => {
      if (current) {
        try {
          setBoard(JSON.parse(event.data))
          setLive(true)
        } catch {}
      }
    })
    events.onerror = () => {
      if (current) setLive(false)
    }
    const timer = setInterval(refresh, 30000)
    return () => {
      current = false
      controller.abort()
      events.close()
      clearInterval(timer)
    }
  }, [quizId, enabled])
  return { board, live }
}
