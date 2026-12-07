import { useEffect, useState } from 'react'
import { api } from '../../../lib/api.js'
import { Field } from '../../ui/Field.jsx'
import {
  inputBaseClass,
  inputNormalClass,
  primaryButtonClass,
  secondaryButtonClass,
} from '../../ui/styles.js'

function dateInput(value) {
  if (!value) return ''
  const date = new Date(value)
  return new Date(date.getTime() - date.getTimezoneOffset() * 60000)
    .toISOString()
    .slice(0, 16)
}
export default function DraftForm({ task, onSave, onCancel }) {
  const [id] = useState(() => task?.id ?? crypto.randomUUID())
  const [standards, setStandards] = useState(null)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [retry, setRetry] = useState(0)
  useEffect(() => {
    const controller = new AbortController()
    api('/onboarding/options', { signal: controller.signal })
      .then((r) => {
        if (!controller.signal.aborted) setStandards(r.school_classes)
      })
      .catch((e) => {
        if (!controller.signal.aborted) setError(e.message)
      })
    return () => controller.abort()
  }, [retry])
  async function save(event) {
    event.preventDefault()
    if (busy) return
    const form = new FormData(event.currentTarget)
    const body = {
      title: form.get('title').trim(),
      instructions: form.get('instructions').trim(),
      max_marks: event.currentTarget.elements.max_marks.valueAsNumber,
      standard_id: Number(form.get('standard')) || null,
      due_at: form.get('due') ? new Date(form.get('due')).toISOString() : null,
    }
    if (!body.title || !body.instructions) {
      setError('Enter a title and student instructions.')
      return
    }
    setBusy(true)
    setError('')
    try {
      if (task)
        await api('/teachers/tasks/' + id, {
          method: 'PATCH',
          body: { ...body, version: task.version },
        })
      else
        await api('/teachers/tasks', { method: 'POST', body: { ...body, id } })
      onSave()
    } catch (e) {
      setError(e.message)
    } finally {
      setBusy(false)
    }
  }
  const field = inputBaseClass + ' ' + inputNormalClass
  return (
    <form
      onSubmit={save}
      className="space-y-4 rounded-2xl border border-indigo-200 p-5"
    >
      <h2 className="font-semibold">{task ? 'Edit draft' : 'New task'}</h2>
      <fieldset disabled={busy} className="grid gap-4">
        <Field
          label="Title"
          name="title"
          maxLength={150}
          defaultValue={task?.title}
          required
        />
        <label className="grid gap-1 text-sm">
          Instructions and questions
          <textarea
            className={field + ' h-auto py-2'}
            rows={6}
            name="instructions"
            maxLength={8000}
            defaultValue={task?.instructions}
            required
          />
        </label>
        <label className="grid gap-1 text-sm">
          Standard
          <select
            key={standards ? 'ready' : 'loading'}
            className={field}
            name="standard"
            defaultValue={task?.standard_id ?? ''}
            disabled={!standards}
          >
            <option value="">All standards at my institute</option>
            {standards?.map((s) => (
              <option value={s.id} key={s.id}>
                {s.name}
              </option>
            ))}
          </select>
        </label>
        <Field
          label="Maximum marks"
          name="max_marks"
          type="number"
          min={1}
          max={32767}
          step={1}
          defaultValue={task?.max_marks ?? 100}
          required
        />
        <Field
          label="Due date and time"
          optional
          type="datetime-local"
          name="due"
          defaultValue={dateInput(task?.due_at)}
        />
      </fieldset>
      {error && (
        <p role="alert" className="text-sm text-rose-700">
          {error}
        </p>
      )}
      {error && !standards && (
        <button type="button" onClick={() => setRetry((n) => n + 1)}>
          Reload standards
        </button>
      )}
      <div className="flex gap-3">
        <button className={primaryButtonClass} disabled={busy || !standards}>
          Save draft
        </button>
        <button
          className={secondaryButtonClass}
          type="button"
          disabled={busy}
          onClick={onCancel}
        >
          Cancel
        </button>
      </div>
    </form>
  )
}
