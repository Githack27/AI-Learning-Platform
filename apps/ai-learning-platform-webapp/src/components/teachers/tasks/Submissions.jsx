import { useState } from 'react'
import { api } from '../../../lib/api.js'
import { useClassTaskList } from '../../pages/tasks/useClassTaskList.js'
import ClassTaskListControls from '../../pages/tasks/ClassTaskListControls.jsx'
import { Field } from '../../ui/Field.jsx'
import { secondaryButtonClass } from '../../ui/styles.js'

function Submission({ row, path, maxMarks, onReviewed }) {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  async function review(event) {
    event.preventDefault()
    if (busy) return
    const form = event.currentTarget
    const score = form.elements.score.valueAsNumber
    if (!Number.isInteger(score) || score < 0 || score > maxMarks) {
      setError(`Enter a whole-number score from 0 to ${maxMarks}.`)
      return
    }
    const feedback = form.elements.feedback.value.trim() || null
    setBusy(true)
    setError('')
    try {
      await api(path + '/' + row.student_id, {
        method: 'PUT',
        body: { score, feedback },
      })
      onReviewed()
    } catch (e) {
      setError(e.message)
    } finally {
      setBusy(false)
    }
  }
  return (
    <article className="space-y-3 rounded-xl border border-slate-200 bg-white p-4">
      <h4 className="text-sm font-semibold">
        {row.student}{' '}
        <span className="font-normal text-slate-500">@{row.username}</span>
      </h4>
      <p className="whitespace-pre-wrap break-words text-sm">{row.answer}</p>
      {row.reviewed_at ? (
        <p className="whitespace-pre-wrap text-sm text-emerald-800">
          {row.score}/{maxMarks}{row.feedback && ' · ' + row.feedback}
        </p>
      ) : (
        <form className="space-y-3" onSubmit={review}>
          <Field
            label={`Score out of ${maxMarks}`}
            type="number"
            min={0}
            max={maxMarks}
            step={1}
            required
            name="score"
          />
          <Field
            label="Feedback for student"
            optional
            name="feedback"
            maxLength={4000}
          />
          <button className={secondaryButtonClass} disabled={busy}>
            Send review
          </button>
        </form>
      )}
      {error && <p role="alert">{error}</p>}
    </article>
  )
}
export default function Submissions({ taskId, maxMarks }) {
  const path = '/teachers/tasks/' + taskId + '/submissions'
  const list = useClassTaskList(path)
  return (
    <section
      aria-label="Student submissions"
      className="space-y-3 border-t border-slate-200 pt-3"
    >
      {!list.loading && !list.error && !list.items.length && (
        <p className="text-sm">No submissions yet.</p>
      )}
      {list.items.map((row) => (
        <Submission
          key={row.student_id}
          row={row}
          maxMarks={maxMarks}
          path={path}
          onReviewed={list.refresh}
        />
      ))}
      <ClassTaskListControls list={list} />
    </section>
  )
}
