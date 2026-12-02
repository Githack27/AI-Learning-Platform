import { lazy, Suspense, useEffect, useRef, useState } from 'react'
import SelectDropdown from '../../ui/dropdown/SelectDropdown.jsx'
import {
  clearUnsavedNote,
  createBlankNote,
  notesApi,
  persistUnsavedNote,
  readUnsavedNote,
  readLegacyNotes,
  removeLegacyNote,
} from './notesStorage.js'
const MarkdownResponse = lazy(
  () => import('../../chat/markdown/MarkdownResponse.jsx'),
)
const formats = [
  { value: 'txt', label: 'Plain text (.txt)' },
  { value: 'md', label: 'Markdown (.md)' },
]
const savedTime = (value) =>
  new Date(value).toLocaleString('en-IN', {
    timeZone: 'Asia/Kolkata',
    month: 'short',
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  })
const hasText = (note) =>
  [note.title, note.topic, note.content].some((value) => value.trim())
const metadata = ({ content: _content, ...note }) => note

export default function NotesPage({ userId, onContextChange }) {
  const [savedNotes, setSavedNotes] = useState([])
  const [activeNote, setActiveNote] = useState(
    () => readUnsavedNote(userId) || createBlankNote(),
  )
  const [dirty, setDirty] = useState(() => Boolean(readUnsavedNote(userId)))
  const [loading, setLoading] = useState(true)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [conflict, setConflict] = useState(false)
  const [searchQuery, setSearchQuery] = useState('')
  const [preview, setPreview] = useState(false)
  const [legacy, setLegacy] = useState(readLegacyNotes)
  const operation = useRef(false)
  const titleInput = useRef(null)
  const saved = savedNotes.some((note) => note.id === activeNote.id)
  const words = activeNote.content.trim().match(/\S+/g)?.length || 0
  const filtered = savedNotes.filter((note) =>
    `${note.title} ${note.topic} ${note.excerpt}`
      .toLowerCase()
      .includes(searchQuery.trim().toLowerCase()),
  )

  useEffect(() => {
    const controller = new AbortController()
    async function load() {
      try {
        const { items } = await notesApi.list(controller.signal)
        const draft = readUnsavedNote(userId)
        const first =
          !draft && items[0]
            ? await notesApi.get(items[0].id, controller.signal)
            : null
        if (controller.signal.aborted) return
        setSavedNotes(items)
        setActiveNote(draft || first || createBlankNote())
        setDirty(Boolean(draft))
      } catch (failure) {
        if (!controller.signal.aborted) setError(failure.message)
      } finally {
        if (!controller.signal.aborted) setLoading(false)
      }
    }
    load()
    return () => controller.abort()
  }, [userId])
  useEffect(() => {
    onContextChange?.(saved ? { noteId: activeNote.id } : {})
  }, [activeNote.id, saved, onContextChange])
  useEffect(() => {
    if (!dirty) return
    const warn = (event) => {
      event.preventDefault()
      event.returnValue = ''
    }
    window.addEventListener('beforeunload', warn)
    return () => window.removeEventListener('beforeunload', warn)
  }, [dirty])

  function updateField(field, value) {
    const next = { ...activeNote, [field]: value }
    setActiveNote(next)
    persistUnsavedNote(next, userId)
    setDirty(true)
    setError('')
    setConflict(false)
  }
  function upsert(note) {
    setSavedNotes((previous) => [
      metadata(note),
      ...previous.filter((item) => item.id !== note.id),
    ])
  }
  async function persist() {
    if (!dirty || !hasText(activeNote)) return true
    if (!activeNote.title.trim()) {
      setError('Note title is required.')
      titleInput.current?.focus()
      return false
    }
    try {
      const result = await notesApi.save(activeNote)
      upsert(result)
      setActiveNote(result)
      clearUnsavedNote(userId)
      setDirty(false)
      setConflict(false)
      return true
    } catch (failure) {
      setError(failure.message)
      setConflict(
        failure.status === 409 && !failure.message.includes('500 notes'),
      )
      return false
    }
  }
  async function perform(action) {
    if (operation.current || loading) return
    operation.current = true
    setBusy(true)
    setError('')
    try {
      await action()
    } catch (failure) {
      setError(failure.message)
    } finally {
      operation.current = false
      setBusy(false)
    }
  }
  const save = () => perform(persist)
  function openNote(note) {
    if (note.id === activeNote.id) return
    perform(async () => {
      if (!(await persist())) return
      const result = await notesApi.get(note.id)
      setActiveNote(result)
      setDirty(false)
      setPreview(false)
    })
  }
  function newNote() {
    perform(async () => {
      if (!(await persist())) return
      clearUnsavedNote(userId)
      setActiveNote(createBlankNote())
      setDirty(false)
      setPreview(false)
    })
  }
  function remove(note) {
    perform(async () => {
      await notesApi.remove(note)
      const next = savedNotes.filter((item) => item.id !== note.id)
      setSavedNotes(next)
      if (activeNote.id === note.id) {
        clearUnsavedNote(userId)
        setActiveNote(
          next[0] ? await notesApi.get(next[0].id) : createBlankNote(),
        )
        setDirty(false)
        setPreview(false)
      }
    })
  }
  function importLegacy() {
    perform(async () => {
      if (!(await persist())) return
      for (const old of legacy) {
        const note = {
          ...createBlankNote(),
          id: old.importId,
          title:
            String(old.title || '').trim().slice(0, 200) ||
            String(old.topic || '').trim().slice(0, 200) ||
            'Imported note',
          topic: String(old.topic || '').slice(0, 200),
          content: old.content,
        }
        let result
        try {
          result = await notesApi.save(note)
        } catch (failure) {
          if (failure.status !== 409) throw failure
          result = await notesApi.get(note.id)
          if (
            result.content !== note.content ||
            result.title !== note.title ||
            result.topic !== note.topic.trim()
          )
            throw failure
        }
        upsert(result)
        removeLegacyNote(old.importId)
        setLegacy((previous) =>
          previous.filter((item) => item.importId !== old.importId),
        )
      }
    })
  }
  function keyDown(event) {
    if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 's') {
      event.preventDefault()
      save()
    }
  }

  return (
    <div
      className="@container flex min-h-full w-full flex-1 flex-col gap-4 p-4 sm:p-5"
      onKeyDown={keyDown}
      aria-busy={loading || busy}
    >
      <header className="flex shrink-0 flex-wrap items-center justify-between gap-3 border-b border-slate-200 pb-3">
        <div className="flex items-baseline gap-3">
          <h1 className="font-display text-xl font-semibold tracking-tight text-slate-900">
            Notes
          </h1>
          <span className="text-xs text-slate-500">
            {loading ? 'Loading…' : `${savedNotes.length} saved`}
          </span>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <span role="status" className="text-[11px] text-amber-800">
            {busy
              ? 'Saving changes…'
              : dirty
                ? 'Unsaved changes'
                : activeNote.updatedAt
                  ? `Saved · ${savedTime(activeNote.updatedAt)}`
                  : ''}
          </span>
          <button
            type="button"
            onClick={newNote}
            disabled={busy || loading}
            className="rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-semibold disabled:opacity-50"
          >
            + New
          </button>
          <button
            type="button"
            onClick={save}
            disabled={busy || loading || !dirty || !activeNote.title.trim()}
            className="rounded-lg bg-amber-600 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-amber-700 disabled:bg-slate-200 disabled:text-slate-400"
          >
            Save note
          </button>
        </div>
      </header>
      {error && (
        <div
          role="alert"
          className="shrink-0 rounded-lg bg-rose-50 p-3 text-xs text-rose-700"
        >
          {error}
          {conflict && (
            <button
              type="button"
              disabled={busy}
              className="ml-2 font-semibold underline"
              onClick={() => {
                const note = {
                  ...activeNote,
                  id: crypto.randomUUID(),
                  revision: null,
                  title: `${activeNote.title.slice(0, 190)} (copy)`,
                }
                setActiveNote(note)
                persistUnsavedNote(note, userId)
                setConflict(false)
                setError('')
                setDirty(true)
              }}
            >
              Keep draft as a new note
            </button>
          )}
        </div>
      )}
      {legacy.length > 0 && (
        <div className="flex shrink-0 flex-wrap items-center justify-between gap-2 rounded-lg bg-amber-50 p-3 text-xs text-amber-900">
          <span>
            {legacy.length} old browser-only notes found. Import them into this
            account if they belong to you.
          </span>
          <button
            type="button"
            onClick={importLegacy}
            disabled={busy || loading}
            className="font-semibold underline"
          >
            Import notes
          </button>
        </div>
      )}
      <div className="grid min-h-0 flex-1 grid-cols-1 grid-rows-[auto_minmax(320px,1fr)] gap-4 @2xl:grid-cols-[210px_minmax(0,1fr)] @2xl:grid-rows-1">
        <aside
          aria-label="Saved notes list"
          className="flex min-h-0 flex-col rounded-xl border border-slate-200 bg-white p-3 @2xl:overflow-hidden"
        >
          <input
            type="search"
            value={searchQuery}
            onChange={(event) => setSearchQuery(event.target.value)}
            placeholder="Filter notes…"
            aria-label="Filter saved notes"
            className="mb-2.5 w-full shrink-0 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs focus:outline-amber-600"
          />
          {!filtered.length ? (
            <p className="p-2 text-xs text-slate-400">
              {loading
                ? 'Loading notes…'
                : savedNotes.length
                  ? 'No matches'
                  : 'No saved notes yet'}
            </p>
          ) : (
            <ul className="flex gap-2 overflow-auto @2xl:min-h-0 @2xl:flex-1 @2xl:flex-col">
              {filtered.map((note) => (
                <li
                  key={note.id}
                  className="min-w-[160px] shrink-0 @2xl:min-w-0"
                >
                  <div
                    className={`flex items-start gap-1 rounded-lg border px-2.5 py-2 ${activeNote.id === note.id ? 'border-amber-600 bg-amber-50/60' : 'border-slate-200'}`}
                  >
                    <button
                      type="button"
                      disabled={busy || loading}
                      onClick={() => openNote(note)}
                      aria-pressed={activeNote.id === note.id}
                      className="min-w-0 flex-1 text-left"
                    >
                      <p className="truncate text-xs font-semibold text-slate-900">
                        {note.title}
                      </p>
                      <p className="mt-0.5 truncate text-[10.5px] text-slate-500">
                        {note.topic || savedTime(note.updatedAt)} · .
                        {note.format}
                      </p>
                    </button>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => remove(note)}
                      aria-label={`Delete ${note.title}`}
                      className="px-1 text-sm text-slate-400 hover:text-rose-700"
                    >
                      ×
                    </button>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </aside>
        <section
          aria-label="Notepad editor"
          className="flex min-h-0 flex-col overflow-hidden rounded-xl border border-amber-200 bg-[#fffef9]"
        >
          <div className="shrink-0 space-y-2 border-b border-amber-200/60 px-5 py-3.5">
            <label className="block text-[10px] font-semibold tracking-wide text-slate-500 uppercase">
              Title (required)
              <input
                ref={titleInput}
                type="text"
                required
                value={activeNote.title}
                disabled={busy || loading}
                maxLength={200}
                onChange={(event) => updateField('title', event.target.value)}
                placeholder="Note title"
                aria-label="Note title"
                className="font-display mt-1 w-full bg-transparent text-base font-semibold text-slate-900 placeholder:text-slate-400 focus:outline-none"
              />
            </label>
            <input
              type="text"
              value={activeNote.topic}
              disabled={busy || loading}
              maxLength={200}
              onChange={(event) => updateField('topic', event.target.value)}
              placeholder="Topic or subject (optional)"
              aria-label="Note topic"
              className="w-full bg-transparent text-xs text-slate-600 placeholder:text-slate-400 focus:outline-none"
            />
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="w-44">
                <SelectDropdown
                  options={formats}
                  value={activeNote.format}
                  onChange={(value) => {
                    updateField('format', value)
                    setPreview(false)
                  }}
                  allowSearch={false}
                  disabled={busy || loading}
                  required
                  aria-label="Note format"
                />
              </div>
              {activeNote.format === 'md' && (
                <div className="flex gap-1" aria-label="Markdown view">
                  {['Write', 'Preview'].map((label, index) => (
                    <button
                      key={label}
                      type="button"
                      onClick={() => setPreview(Boolean(index))}
                      aria-pressed={preview === Boolean(index)}
                      className={`rounded-md px-2.5 py-1 text-xs font-medium ${preview === Boolean(index) ? 'bg-amber-100 text-amber-900' : 'text-slate-500'}`}
                    >
                      {label}
                    </button>
                  ))}
                </div>
              )}
            </div>
          </div>
          <div className="flex min-h-0 flex-1 flex-col p-5">
            {preview && activeNote.format === 'md' ? (
              <div
                className="min-h-[200px] flex-1 overflow-auto"
                aria-label="Markdown preview"
              >
                <Suspense
                  fallback={
                    <p className="text-xs text-slate-500">Rendering preview…</p>
                  }
                >
                  <MarkdownResponse content={activeNote.content} />
                </Suspense>
              </div>
            ) : (
              <textarea
                value={activeNote.content}
                disabled={busy || loading}
                maxLength={262144}
                onChange={(event) => updateField('content', event.target.value)}
                placeholder={
                  activeNote.format === 'md'
                    ? 'Write Markdown here: # Heading, **bold**, lists, tables, equations…'
                    : 'Write notes as you chat with your assistant…'
                }
                aria-label="Note content"
                className={`min-h-[200px] w-full flex-1 resize-none bg-transparent text-[13.5px] leading-7 text-slate-800 placeholder:text-slate-400 focus:outline-none ${activeNote.format === 'md' ? 'font-mono' : ''}`}
              />
            )}
          </div>
          <footer className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-t border-amber-200/60 bg-amber-50/30 px-5 py-2.5 text-[11px] text-slate-500">
            <span>
              {words} {words === 1 ? 'word' : 'words'} ·{' '}
              {activeNote.content.length} chars · .{activeNote.format}
            </span>
            <div className="flex items-center gap-3">
              {saved && (
                <>
                  <a
                    href={`/api/notes/${activeNote.id}/download`}
                    className="font-semibold hover:text-slate-900"
                  >
                    Download saved file
                  </a>
                  <button
                    type="button"
                    onClick={() => remove(activeNote)}
                    disabled={busy}
                    className="font-semibold hover:text-rose-700"
                  >
                    Delete note
                  </button>
                </>
              )}
              <span className="text-slate-400">Ctrl+S to save</span>
            </div>
          </footer>
        </section>
      </div>
    </div>
  )
}
