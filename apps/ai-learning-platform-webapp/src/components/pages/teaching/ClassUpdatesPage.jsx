import { useState } from 'react'
import { Field } from '../../ui/Field.jsx'
import { primaryButtonClass } from '../../ui/styles.js'
import { meetingLink } from './meetingLink.js'

export default function ClassUpdatesPage({ page }) {
  const [error, setError] = useState('')
  const meetings = page === 'meetings'

  function join(event) {
    event.preventDefault()
    const url = meetingLink(new FormData(event.currentTarget).get('link'))
    if (!url) {
      setError('Enter a valid HTTPS meeting link.')
      return
    }
    setError('')
    window.open(url, '_blank', 'noopener,noreferrer')
  }

  return (
    <div className="space-y-5 p-5 sm:p-8">
      <h1 className="font-display text-2xl font-semibold tracking-tight text-slate-900">
        {meetings ? 'Meetings' : 'Announcements'}
      </h1>
      <p className="rounded-xl border border-dashed border-slate-200 bg-slate-50 p-4 text-sm text-slate-600">
        {meetings ? 'No upcoming meetings scheduled.' : 'No class announcements yet.'}
      </p>
      {meetings && (
        <form onSubmit={join} className="space-y-4 rounded-2xl border border-slate-200 p-5">
          <Field
            label="Meeting link from your teacher"
            name="link"
            type="url"
            placeholder="https://"
            error={error}
            onChange={() => setError('')}
            required
          />
          <button type="submit" className={primaryButtonClass}>Join meeting</button>
        </form>
      )}
    </div>
  )
}
