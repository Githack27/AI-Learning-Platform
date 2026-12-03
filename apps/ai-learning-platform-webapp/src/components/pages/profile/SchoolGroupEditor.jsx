import { useEffect, useState } from 'react'
import { api } from '../../../lib/api.js'
import SelectDropdown from '../../ui/dropdown/SelectDropdown.jsx'
export default function SchoolGroupEditor({ session, onUpdate }) {
  const [options, setOptions] = useState(null),
    [group, setGroup] = useState(
      session?.profile?.details?.school_group_id || null,
    ),
    [busy, setBusy] = useState(false),
    [error, setError] = useState(''),
    [saved, setSaved] = useState(false)
  const senior = ['CLASS_11', 'CLASS_12'].includes(
    session?.profile?.details?.class_code,
  )
  useEffect(() => {
    if (!senior) return
    const c = new AbortController()
    api('/onboarding/options', { signal: c.signal })
      .then(setOptions)
      .catch((e) => {
        if (!c.signal.aborted) setError(e.message)
      })
    return () => c.abort()
  }, [senior])
  if (!senior) return null
  const subjects = (options?.school_group_subjects || []).filter(
    (s) => s.groupId === group && s.included,
  )
  async function save(e) {
    e.preventDefault()
    setBusy(true)
    setError('')
    setSaved(false)
    try {
      const updated = await api('/profile/school-group', {
        method: 'PATCH',
        body: { school_group_id: group },
      })
      onUpdate?.(updated)
      setSaved(true)
      window.dispatchEvent(new Event('school-group-updated'))
    } catch (e) {
      setError(e.message)
    } finally {
      setBusy(false)
    }
  }
  return (
    <form
      onSubmit={save}
      className="rounded-2xl border border-indigo-200 bg-indigo-50/30 p-5 space-y-3"
    >
      <h2 className="font-semibold text-sm text-slate-900">
        Subject group <span className="text-rose-600">*</span>
      </h2>
      <p className="text-xs text-slate-600">
        Required for Classes 11 and 12. Choose the core subjects you study. Your
        group determines the quiz you receive; changing it does not give another
        attempt.
      </p>
      <SelectDropdown
        label="Subject group"
        required
        allowSearch
        options={options?.school_groups || []}
        value={group}
        onChange={(value) => {
          setGroup(value)
          setSaved(false)
        }}
        disabled={!options || busy}
      />
      <div className="flex flex-wrap gap-2">
        {subjects.map((s) => (
          <span
            key={s.subjectId}
            className="rounded bg-white border border-indigo-100 px-2 py-1 text-xs text-slate-700"
          >
            {s.name}
          </span>
        ))}
      </div>
      <p className="text-[11px] text-slate-500">
        Core subject combinations are listed here; language courses vary by
        school.
      </p>
      {error && (
        <p role="alert" className="text-xs text-rose-700">
          {error}
        </p>
      )}
      {saved && (
        <p role="status" className="text-xs text-emerald-700">
          Subject group saved.
        </p>
      )}
      <button
        disabled={!group || busy}
        className="rounded-lg bg-indigo-600 px-4 py-2 text-xs font-semibold text-white disabled:opacity-50"
      >
        {busy ? 'Saving…' : 'Save subject group'}
      </button>
    </form>
  )
}
