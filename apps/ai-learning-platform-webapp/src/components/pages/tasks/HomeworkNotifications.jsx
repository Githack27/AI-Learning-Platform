import { useEffect, useState } from 'react'
import { api } from '../../../lib/api.js'
export default function HomeworkNotifications({ onOpenTasks }) {
  const [notices, setNotices] = useState([])
  useEffect(() => {
    let active = true,
      busy = false
    const controller = new AbortController()
    const check = async () => {
      if (
        !active ||
        busy ||
        document.visibilityState !== 'visible' ||
        !document.hasFocus()
      )
        return
      busy = true
      try {
        const result = await api('/tasks/notifications/claim', {
          method: 'POST',
          body: {},
          signal: AbortSignal.any([
            controller.signal,
            AbortSignal.timeout(10000),
          ]),
        })
        if (active && result.notices.length) {
          setNotices((previous) => [...previous, ...result.notices].slice(-3))
          window.dispatchEvent(new Event('homework-updated'))
        }
      } catch {
        /* Retry on the next active interval; reminders remain server-side. */
      } finally {
        busy = false
      }
    }
    check()
    const timer = setInterval(check, 60000)
    window.addEventListener('focus', check)
    document.addEventListener('visibilitychange', check)
    return () => {
      active = false
      controller.abort()
      clearInterval(timer)
      window.removeEventListener('focus', check)
      document.removeEventListener('visibilitychange', check)
    }
  }, [])
  const notice = notices[0]
  useEffect(() => {
    if (!notice) return
    const timer = setTimeout(() => setNotices((rows) => rows.slice(1)), 30000)
    return () => clearTimeout(timer)
  }, [notice])
  if (!notice) return null
  return (
    <aside
      role="status"
      aria-label="Homework notification"
      className="fixed right-5 bottom-5 z-50 w-[min(360px,calc(100vw-40px))] rounded-2xl border border-emerald-200 bg-white p-5 shadow-xl"
    >
      <p className="text-sm font-semibold text-emerald-900">
        {notice.kind === 'assigned'
          ? 'Your tutor assigned homework'
          : `${notice.count} ${notice.count === 1 ? 'homework task is' : 'homework tasks are'} past due`}
      </p>
      <p className="mt-2 text-xs leading-6 text-slate-600">
        {notice.kind === 'assigned'
          ? `${notice.title}. Complete it in Tasks within 24 hours.`
          : 'Please complete your pending work. We’ll remind you again in an hour while you use the app.'}
      </p>
      <div className="mt-3 flex gap-3">
        <button
          type="button"
          onClick={() => {
            onOpenTasks()
            setNotices((rows) => rows.slice(1))
          }}
          className="rounded-lg bg-emerald-600 px-3 py-2 text-xs font-semibold text-white"
        >
          Open Tasks
        </button>
        <button
          type="button"
          onClick={() => setNotices((rows) => rows.slice(1))}
          className="px-3 py-2 text-xs text-slate-500"
        >
          Dismiss
        </button>
      </div>
    </aside>
  )
}
