import { useEffect, useState } from 'react'
import { api } from '../../../lib/api.js'
import {
  primaryButtonClass,
  inputBaseClass,
  inputNormalClass,
} from '../../ui/styles.js'
export default function ClassAssignment({ summary, onSubmitted, onClose }) {
  const [task, setTask] = useState(null)
  const [revision, setRevision] = useState(0)
  const [readError, setReadError] = useState('')
  const [answer, setAnswer] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  useEffect(() => {
    const controller = new AbortController()
    api('/class-tasks/' + summary.id, { signal: controller.signal })
      .then((details) => {
        if (!controller.signal.aborted) {
          setTask(details)
          setReadError('')
        }
      })
      .catch((e) => {
        if (!controller.signal.aborted) {
          setTask(null)
          setReadError(e.message)
        }
      })
    return () => controller.abort()
  }, [summary.id, summary.submittedAt, summary.reviewedAt, revision])

  async function submit(event) {
    event.preventDefault()
    if (busy || !answer.trim()) return
    setBusy(true)
    setError('')
    try {
      const saved = await api('/class-tasks/' + task.id + '/answer', {
        method: 'PUT',
        body: { answer },
      })
      setTask({ ...task, submitted_at: saved.submitted_at, answer: answer.trim() })
      onSubmitted()
    } catch (e) {
      setError(e.message)
    } finally {
      setBusy(false)
    }
  }
  return (
    <section aria-label="Assignment from your teacher" className="space-y-3 rounded-xl border border-emerald-200 bg-white p-5">
      <div className="flex items-baseline justify-between gap-3">
        <h2 className="font-display break-words font-semibold">{summary.title}</h2>
        <button type="button" onClick={onClose} className="text-xs font-semibold text-brand">Close</button>
      </div>
      {readError && <p role="alert" className="text-sm text-rose-700">
        {readError} <button type="button" className="underline" onClick={() => setRevision(n => n + 1)}>Retry</button>
      </p>}
      {!task && !readError && <p role="status" className="text-sm">Opening task…</p>}
      {task && <div className="space-y-3">
        <p className="text-xs text-slate-600">
          {task.teacher} · {task.standard || 'All standards'}
          {' · '}{task.max_marks} marks
          {task.due_at && ' · Due ' + new Date(task.due_at).toLocaleString()}
        </p>
        <p className="whitespace-pre-wrap break-words text-sm">
          {task.instructions}
        </p>
        {task.submitted_at ? (
          <>
            <h4 className="text-xs font-semibold">Your submission</h4>
            <p className="whitespace-pre-wrap break-words text-sm">
              {task.answer ?? answer}
            </p>
            <p className="whitespace-pre-wrap break-words text-sm text-emerald-800">
              {task.reviewed_at
                ? `Teacher review · ${task.score}/${task.max_marks}${task.feedback ? ' · ' + task.feedback : ''}`
                : 'Awaiting teacher review.'}
            </p>
          </>
        ) : summary.isPastDue || (task.due_at && new Date(task.due_at) <= new Date()) ? (
          <p className="text-sm">The due date has passed.</p>
        ) : (
          <form className="space-y-3" onSubmit={submit}>
            <label className="grid gap-1 text-sm">
              Your answer
              <textarea
                rows={5}
                className={
                  inputBaseClass + ' ' + inputNormalClass + ' h-auto py-2'
                }
                required
                maxLength={12000}
                value={answer}
                onChange={(e) => setAnswer(e.target.value)}
              />
            </label>
            <button
              className={primaryButtonClass}
              disabled={busy || !answer.trim()}
            >
              Submit final answer
            </button>
          </form>
        )}
        {error && (
          <p role="alert" className="text-sm text-rose-700">
            {error}
          </p>
        )}
      </div>}
    </section>
  )
}
