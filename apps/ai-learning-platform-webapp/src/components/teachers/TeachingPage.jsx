import { useState } from 'react'
import { Field } from '../ui/Field.jsx'
import {
  inputBaseClass,
  inputNormalClass,
  labelClass,
  primaryButtonClass,
  secondaryButtonClass,
  textButtonClass,
} from '../ui/styles.js'
import { meetingLink } from '../pages/teaching/meetingLink.js'

const formInput = `${inputBaseClass} ${inputNormalClass}`
const card = 'rounded-2xl border border-slate-200 bg-white p-4 sm:p-5'
const days = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday']
const pages = {
  exams: { title: 'Exam', item: 'exam', prompt: 'Questions and instructions', date: 'Start time' },
  assessments: { title: 'Assessments', item: 'assessment', prompt: 'Questions and instructions', date: 'Due date' },
  meetings: { title: 'Meetings', item: 'meeting', prompt: 'Agenda', date: 'Meeting time' },
  announcements: { title: 'Announcements', item: 'announcement', prompt: 'Message' },
  'time-table': { title: 'Time Table', item: 'lesson' },
}

function EntryForm({ page, entry, subject, onSave, onCancel }) {
  const [error, setError] = useState('')
  const config = pages[page]
  const timetable = page === 'time-table'
  const meeting = page === 'meetings'

  function submit(event) {
    event.preventDefault()
    const values = Object.fromEntries(
      Array.from(new FormData(event.currentTarget), ([name, value]) => [name, value.trim()]),
    )
    if (!values.title || !values.audience || (!meeting && !timetable && !values.details)) {
      setError('Complete the required fields.')
      return
    }
    if (meeting) {
      const url = meetingLink(values.link)
      if (!url) {
        setError('Enter a valid HTTPS meeting link.')
        return
      }
      values.link = url
    }
    if (timetable && values.end <= values.start) {
      setError('Choose an end time after the start time.')
      return
    }
    onSave({ ...values, id: entry?.id, kind: page })
  }

  return (
    <form
      onSubmit={submit}
      onChange={() => setError('')}
      aria-label={entry ? `Edit ${config.item}` : `New ${config.item}`}
      className={`${card} space-y-4`}
    >
      <Field label={timetable ? 'Lesson' : 'Title'} name="title" defaultValue={entry?.title ?? (timetable ? subject : '')} maxLength={120} required />
      <Field label={timetable ? 'Class' : 'Class or audience'} name="audience" defaultValue={entry?.audience} maxLength={100} required />
      {timetable ? (
        <>
          <label className="grid gap-1.5">
            <span className={labelClass}>Day</span>
            <select name="day" className={formInput} defaultValue={entry?.day ?? days[0]}>
              {days.map((day) => <option key={day}>{day}</option>)}
            </select>
          </label>
          <div className="grid gap-4 @md:grid-cols-2">
            <Field label="Start time" type="time" name="start" defaultValue={entry?.start} required />
            <Field label="End time" type="time" name="end" defaultValue={entry?.end} required />
          </div>
        </>
      ) : (
        <>
          <label className="grid gap-1.5">
            <span className={labelClass}>{config.prompt}{meeting && ' (optional)'}</span>
            <textarea
              className={`${formInput} h-auto py-2.5`}
              name="details"
              rows={4}
              maxLength={5000}
              defaultValue={entry?.details}
              required={!meeting}
            />
          </label>
          {config.date && (
            <Field
              label={config.date}
              name="date"
              type="datetime-local"
              defaultValue={entry?.date}
              required={meeting || page === 'exams'}
              optional={!meeting && page !== 'exams'}
            />
          )}
          {page === 'exams' && (
            <Field label="Duration in minutes" name="duration" type="number" min={1} max={600} defaultValue={entry?.duration} required />
          )}
          {meeting && <Field label="Meeting link" name="link" type="url" placeholder="https://" defaultValue={entry?.link} required />}
        </>
      )}
      {error && <p role="alert" className="text-sm text-rose-700">{error}</p>}
      <div className="flex flex-wrap gap-3">
        <button type="button" className={secondaryButtonClass} onClick={onCancel}>Cancel</button>
        <button type="submit" className={primaryButtonClass}>{timetable ? 'Save lesson' : 'Save draft'}</button>
      </div>
    </form>
  )
}

function ReviewPanel() {
  const [preview, setPreview] = useState(false)
  const [saved, setSaved] = useState(false)
  return (
    <section aria-label="Submissions" className={`${card} space-y-3`}>
      <h2 className="text-sm font-semibold text-slate-900">Submissions</h2>
      <p className="text-sm text-slate-600">No student submissions to review.</p>
      <button type="button" className={textButtonClass} aria-expanded={preview} onClick={() => {
        setPreview(!preview)
        setSaved(false)
      }}>
        {preview ? 'Close review preview' : 'Preview submission review'}
      </button>
      {preview && (
        <form className="space-y-4 rounded-xl bg-slate-50 p-4" onChange={() => setSaved(false)} onSubmit={(event) => {
          event.preventDefault()
          setSaved(true)
        }}>
          <div>
            <h3 className="text-sm font-semibold text-slate-900">Example submission</h3>
            <p className="mt-1 text-sm text-slate-600">I compared two examples and explained how I reached my answer.</p>
          </div>
          <Field label="Score out of 10" name="score" type="number" min={0} max={10} required />
          <Field label="Feedback" name="feedback" maxLength={500} required />
          <button type="submit" className={secondaryButtonClass}>Save preview feedback</button>
          {saved && <p role="status" className="text-sm text-emerald-700">Preview feedback saved for this example.</p>}
        </form>
      )}
    </section>
  )
}

function EntryList({ entries, onEdit, onRemove }) {
  return (
    <ul className="space-y-2">
      {entries.map((entry) => (
        <li key={entry.id} className="flex flex-wrap items-start justify-between gap-3 rounded-xl border border-slate-200 bg-slate-50/70 p-3">
          <div className="min-w-0">
            <h3 className="break-words text-sm font-semibold text-slate-900">{entry.title}</h3>
            <p className="mt-1 break-words text-xs text-slate-600">
              {[
                entry.audience,
                entry.start && `${entry.start}–${entry.end}`,
                entry.date?.replace('T', ' '),
                entry.duration && `${entry.duration} min`,
              ].filter(Boolean).join(' · ')}
            </p>
            {entry.details && <p className="mt-2 whitespace-pre-wrap break-words text-sm text-slate-700">{entry.details}</p>}
            {entry.link && (
              <a href={entry.link} target="_blank" rel="noopener noreferrer" className="mt-2 inline-block text-sm font-semibold text-brand hover:underline">
                Open meeting link
              </a>
            )}
          </div>
          <div className="flex gap-1 text-xs">
            <button type="button" className={textButtonClass} aria-label={`Edit ${entry.title}`} onClick={() => onEdit(entry)}>Edit</button>
            <button type="button" className={textButtonClass} aria-label={`Remove ${entry.title}`} onClick={() => onRemove(entry.id)}>Remove</button>
          </div>
        </li>
      ))}
    </ul>
  )
}

export default function TeachingPage({ page, entries, subject, onSave, onRemove }) {
  const [editor, setEditor] = useState(null)
  const config = pages[page]
  const timetable = page === 'time-table'
  const reviewable = ['exams', 'assessments'].includes(page)
  const listProps = {
    onEdit: setEditor,
    onRemove: (id) => {
      if (editor?.id === id) setEditor(null)
      onRemove(id)
    },
  }

  return (
    <div className="@container space-y-5 p-5 sm:p-8">
      <header className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="font-display text-2xl font-semibold tracking-tight text-slate-900">{config.title}</h1>
          <p className="mt-1 text-sm text-slate-600">
            {timetable
              ? 'Plan your weekly lessons for this session.'
              : 'Drafts stay in this tab until you reload or sign out.'}
          </p>
        </div>
        {!editor && (
          <button type="button" onClick={() => setEditor({})} className={`${primaryButtonClass} flex-none`}>
            {timetable ? 'Add lesson' : `New ${config.item}`}
          </button>
        )}
      </header>
      {editor && (
        <EntryForm
          key={editor.id ?? 'new'}
          page={page}
          subject={subject}
          entry={editor.id ? editor : null}
          onCancel={() => setEditor(null)}
          onSave={(entry) => {
            onSave(entry)
            setEditor(null)
          }}
        />
      )}
      {timetable ? (
        <div aria-label="Weekly schedule" className="grid gap-3 @lg:grid-cols-2">
          {days.map((day) => {
            const lessons = entries.filter((entry) => entry.day === day)
              .sort((first, second) => first.start.localeCompare(second.start))
            return (
              <section key={day} className={`${card} min-w-0 space-y-2`}>
                <h2 className="text-sm font-semibold text-slate-900">{day}</h2>
                {lessons.length ? <EntryList entries={lessons} {...listProps} /> : (
                  <p className="text-sm text-slate-500">No lessons planned.</p>
                )}
              </section>
            )
          })}
        </div>
      ) : (
        <section aria-label="Drafts" className={`${card} space-y-3`}>
          <h2 className="text-sm font-semibold text-slate-900">Drafts</h2>
          {entries.length ? <EntryList entries={entries} {...listProps} /> : (
            <p className="text-sm text-slate-500">No drafts yet.</p>
          )}
        </section>
      )}
      {reviewable && <ReviewPanel />}
    </div>
  )
}
