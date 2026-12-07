import { useState } from 'react'
import { api } from '../../../lib/api.js'
import { useClassTaskList } from '../../pages/tasks/useClassTaskList.js'
import ClassTaskListControls from '../../pages/tasks/ClassTaskListControls.jsx'
import {
  primaryButtonClass,
  secondaryButtonClass,
  textButtonClass,
} from '../../ui/styles.js'
import DraftForm from './DraftForm.jsx'
import Submissions from './Submissions.jsx'

export default function TeacherTasksPage({ institute, onProfile, onAsk }) {
  const list = useClassTaskList('/teachers/tasks')
  const [editor, setEditor] = useState(null)
  const [reviewId, setReviewId] = useState(null)
  const [busy, setBusy] = useState(false)
  const [notice, setNotice] = useState('')
  const [error, setError] = useState('')
  async function discard(task) {
    if (!window.confirm(`Discard the unpublished draft "${task.title}"?`))
      return
    setBusy(true)
    setError('')
    try {
      await api('/teachers/tasks/' + task.id, {
        method: 'DELETE',
        body: { version: task.version },
      })
      setNotice('Draft discarded.')
      list.refresh()
    } catch (e) {
      setError(e.message)
    } finally {
      setBusy(false)
    }
  }
  async function publish(task) {
    setBusy(true)
    setError('')
    setNotice('')
    try {
      await api('/teachers/tasks/' + task.id + '/publish', {
        method: 'POST',
        body: { version: task.version, institute },
      })
      setNotice('Task published. Eligible students can now open it in Tasks.')
      list.refresh()
    } catch (e) {
      setError(e.message)
    } finally {
      setBusy(false)
    }
  }
  return (
    <div className="space-y-5 p-5 sm:p-8">
      <header className="space-y-3">
        <h1 className="font-display text-2xl font-semibold">Tasks</h1>
        {institute ? (
          <p className="text-sm text-slate-600">{institute}</p>
        ) : (
          <button onClick={onProfile} className={textButtonClass}>
            Add your institute in Profile to publish tasks
          </button>
        )}
        <div className="flex flex-wrap gap-2">
          <button
            className={primaryButtonClass}
            disabled={!!editor}
            onClick={() => setEditor({})}
          >
            New task
          </button>
          <button className={secondaryButtonClass} onClick={onAsk}>
            Create with assistant
          </button>
        </div>
      </header>
      {editor && (
        <DraftForm
          key={editor.id ?? 'new'}
          task={editor.id ? editor : null}
          onCancel={() => setEditor(null)}
          onSave={() => {
            setEditor(null)
            setNotice('Draft saved.')
            setError('')
            list.setPage(1)
            list.refresh()
          }}
        />
      )}
      {error && (
        <p role="alert" className="text-sm text-rose-700">
          {error}
        </p>
      )}
      {notice && (
        <p role="status" className="text-sm text-emerald-700">
          {notice}
        </p>
      )}
      {!list.loading && !list.error && !list.items.length && (
        <p className="text-sm text-slate-600">No tasks yet.</p>
      )}
      {list.items.map((task) => (
        <article
          key={task.id}
          className="space-y-3 rounded-2xl border border-slate-200 bg-white p-5"
        >
          <p className="text-xs font-semibold text-indigo-700">
            {task.published_at ? 'Published' : 'Draft'} ·{' '}
            {task.standard || 'All standards'}
            {task.published_institute && ' at ' + task.published_institute} · {task.teacher} · {task.max_marks} marks
          </p>
          <h2 className="font-display break-words text-lg font-semibold">
            {task.title}
          </h2>
          <p className="whitespace-pre-wrap break-words text-sm">
            {task.instructions}
          </p>
          {task.due_at && (
            <p className="text-xs">
              Due {new Date(task.due_at).toLocaleString()}
            </p>
          )}
          {task.owned && !task.published_at && (
            <div className="flex flex-wrap gap-2">
              <button
                className={secondaryButtonClass}
                disabled={!!editor || busy}
                onClick={() => setEditor(task)}
              >
                Edit draft
              </button>
              <button
                className={textButtonClass}
                disabled={!!editor || busy}
                onClick={() => discard(task)}
              >
                Discard draft
              </button>
              <button
                className={primaryButtonClass}
                disabled={!!editor || !institute || busy}
                onClick={() => publish(task)}
              >
                Publish to {task.standard || 'all standards'}
                {institute && ' at ' + institute}
              </button>
            </div>
          )}
          {task.owned && task.published_at && (
            <button
              className={textButtonClass}
              aria-expanded={reviewId === task.id}
              onClick={() => setReviewId(reviewId === task.id ? null : task.id)}
            >
              Submissions ({task.submissions})
            </button>
          )}
          {reviewId === task.id && <Submissions taskId={task.id} maxMarks={task.max_marks} />}
        </article>
      ))}
      <ClassTaskListControls list={list} />
    </div>
  )
}
