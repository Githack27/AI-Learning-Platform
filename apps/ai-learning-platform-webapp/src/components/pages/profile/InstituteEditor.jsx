import { useState } from 'react'
import { api } from '../../../lib/api.js'
import { Field } from '../../ui/Field.jsx'
import { secondaryButtonClass } from '../../ui/styles.js'

export default function InstituteEditor({ institute, standard, onUpdate }) {
  const [name, setName] = useState(institute || '')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [saved, setSaved] = useState(false)
  async function submit(event) {
    event.preventDefault()
    setBusy(true)
    setError('')
    try {
      const updated = await api('/profile/institute', {
        method: 'PATCH',
        body: { name: name.trim() },
      })
      onUpdate?.(updated)
      setName(updated.profile.details.institution || '')
      setSaved(true)
    } catch (e) {
      setError(e.message)
    } finally {
      setBusy(false)
    }
  }
  return (
    <form
      className="space-y-3 rounded-2xl border border-slate-200 p-5"
      onSubmit={submit}
    >
      <Field
        label="Institute name"
        optional
        hint="Use the institute name shared by teachers and students for class tasks."
        maxLength={200}
        value={name}
        disabled={busy}
        onChange={(e) => {
          setName(e.target.value)
          setSaved(false)
        }}
      />
      {standard && (
        <p className="text-sm text-slate-600">Your standard · {standard}</p>
      )}
      <button
        className={secondaryButtonClass}
        disabled={busy || name.trim() === (institute || '')}
      >
        Save institute
      </button>
      {saved && <p role="status">Institute saved.</p>}
      {error && <p role="alert">{error}</p>}
    </form>
  )
}
