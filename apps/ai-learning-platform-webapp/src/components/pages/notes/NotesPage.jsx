import { lazy, Suspense, useEffect, useRef, useState } from 'react'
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
  { value: 'txt', label: '.txt', title: 'Plain text (.txt)' },
  { value: 'md', label: '.md', title: 'Markdown (.md)' },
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
      className="@container flex min-h-full w-full flex-1 flex-col gap-4 bg-white p-4 sm:p-5"
      onKeyDown={keyDown}
      aria-busy={loading || busy}
    >
      <header className="flex shrink-0 flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-3">
        <div className="flex items-baseline gap-2.5">
          <h1 className="font-display text-lg font-semibold tracking-tight text-slate-900">
            Notes
          </h1>
          <span className="text-xs text-slate-400 tabular-nums">
            {loading ? 'Loading…' : `${savedNotes.length} saved`}
          </span>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <span
            role="status"
            className="inline-flex items-center gap-1.5 text-[11.5px] text-slate-500"
          >
            {dirty && !busy && (
              <span
                aria-hidden="true"
                className="size-1.5 rounded-full bg-brand"
              />
            )}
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
            className="rounded-lg border border-slate-200/90 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 shadow-2xs transition-colors hover:border-slate-300 hover:bg-slate-50 disabled:opacity-50"
          >
            + New
          </button>
          <button
            type="button"
            onClick={save}
            disabled={busy || loading || !dirty || !activeNote.title.trim()}
            className="rounded-lg bg-brand-deep px-3.5 py-1.5 text-xs font-semibold text-white shadow-2xs transition-colors hover:bg-[#2a2678] disabled:bg-slate-100 disabled:text-slate-400 disabled:shadow-none"
          >
            Save note
          </button>
        </div>
      </header>
      {error && (
        <div
          role="alert"
          className="shrink-0 rounded-xl border border-rose-200/80 bg-rose-50/80 px-3.5 py-2.5 text-xs text-rose-700"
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
        <div className="flex shrink-0 flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200/85 bg-slate-50/80 px-3.5 py-2.5 text-xs text-slate-700">
          <span>
            {legacy.length} old browser-only notes found. Import them into this
            account if they belong to you.
          </span>
          <button
            type="button"
            onClick={importLegacy}
            disabled={busy || loading}
            className="font-semibold text-brand underline hover:text-brand-hover"
          >
            Import notes
          </button>
        </div>
      )}
      <div className="grid min-h-0 flex-1 grid-cols-1 grid-rows-[auto_minmax(320px,1fr)] gap-4 @2xl:grid-cols-[216px_minmax(0,1fr)] @2xl:grid-rows-1">
        <aside
          aria-label="Saved notes list"
          className="flex min-h-0 flex-col rounded-2xl border border-slate-200/85 bg-slate-50/40 p-2.5 @2xl:overflow-hidden"
        >
          <input
            type="search"
            value={searchQuery}
            onChange={(event) => setSearchQuery(event.target.value)}
            placeholder="Filter notes…"
            aria-label="Filter saved notes"
            className="mb-2 w-full shrink-0 rounded-xl border border-slate-200/90 bg-white px-3 py-1.5 text-xs text-slate-800 placeholder:text-slate-400 transition-colors focus:border-brand/50 focus:ring-2 focus:ring-brand/10 focus:outline-none"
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
            <ul className="flex gap-1.5 overflow-auto @2xl:min-h-0 @2xl:flex-1 @2xl:flex-col">
              {filtered.map((note) => {
                const isSelected = activeNote.id === note.id
                return (
                  <li
                    key={note.id}
                    className="min-w-[164px] shrink-0 @2xl:min-w-0"
                  >
                    <div
                      className={`group flex items-center gap-1.5 rounded-xl border px-2.5 py-2 transition-colors ${
                        isSelected
                          ? 'border-indigo-200/80 bg-indigo-50/75'
                          : 'border-transparent hover:bg-white/90 hover:border-slate-200/70'
                      }`}
                    >
                      <button
                        type="button"
                        disabled={busy || loading}
                        onClick={() => openNote(note)}
                        aria-pressed={isSelected}
                        className="min-w-0 flex-1 text-left"
                      >
                        <p className="truncate text-xs font-semibold text-slate-900">
                          {note.title}
                        </p>
                        <p className="mt-0.5 truncate text-[11px] text-slate-500">
                          {note.topic || savedTime(note.updatedAt)} · .
                          {note.format}
                        </p>
                      </button>
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => remove(note)}
                        aria-label={`Delete ${note.title}`}
                        className="grid size-5 shrink-0 place-items-center rounded-md text-slate-400 opacity-70 transition-all group-hover:opacity-100 hover:bg-rose-50 hover:text-rose-600"
                      >
                        ×
                      </button>
                    </div>
                  </li>
                )
              })}
            </ul>
          )}
        </aside>
        <section
          aria-label="Notepad editor"
          className="flex min-h-0 flex-col overflow-hidden rounded-2xl border border-slate-200/85 bg-white shadow-[0_1px_4px_rgba(15,23,42,0.03)]"
        >
          <div className="shrink-0 border-b border-slate-100 px-5 pt-4 pb-3">
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0 flex-1 space-y-1">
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
                  className="font-display w-full bg-transparent text-[17px] leading-snug font-semibold tracking-tight text-slate-900 placeholder:text-slate-300 focus:outline-none"
                />
                <input
                  type="text"
                  value={activeNote.topic}
                  disabled={busy || loading}
                  maxLength={200}
                  onChange={(event) => updateField('topic', event.target.value)}
                  placeholder="Topic or subject (optional)"
                  aria-label="Note topic"
                  className="w-full bg-transparent text-xs text-slate-500 placeholder:text-slate-400 focus:outline-none"
                />
              </div>
              {activeNote.format === 'md' && (
                <div
                  role="group"
                  aria-label="Markdown view"
                  className="inline-flex shrink-0 items-center rounded-lg border border-slate-200/85 bg-slate-100/75 p-0.5"
                >
                  {['Write', 'Preview'].map((label, index) => {
                    const isPressed = preview === Boolean(index)
                    return (
                      <button
                        key={label}
                        type="button"
                        onClick={() => setPreview(Boolean(index))}
                        aria-pressed={isPressed}
                        className={`rounded-md px-2 py-1 text-[11px] font-medium leading-none transition-all ${
                          isPressed
                            ? 'bg-white text-brand-deep shadow-2xs'
                            : 'text-slate-500 hover:text-slate-800'
                        }`}
                      >
                        {label}
                      </button>
                    )
                  })}
                </div>
              )}
            </div>
          </div>
          <div className="flex min-h-0 flex-1 flex-col px-5 py-4">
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
                className={`min-h-[200px] w-full flex-1 resize-none bg-transparent text-[14px] leading-7 text-slate-800 placeholder:text-slate-400 focus:outline-none ${activeNote.format === 'md' ? 'font-mono text-[13.5px]' : ''}`}
              />
            )}
          </div>
          <footer className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-t border-slate-100 bg-slate-50/50 px-5 py-2 text-[11px] text-slate-500">
            <div className="flex items-center gap-2.5">
              <span className="tabular-nums">
                {words} {words === 1 ? 'word' : 'words'} ·{' '}
                {activeNote.content.length} chars
              </span>
              <div
                role="group"
                aria-label="Note format"
                className="inline-flex items-center rounded-md border border-slate-200/90 bg-slate-100/80 p-0.5"
              >
                {formats.map((fmt) => {
                  const selected = activeNote.format === fmt.value
                  return (
                    <button
                      key={fmt.value}
                      type="button"
                      disabled={busy || loading}
                      title={fmt.title}
                      aria-label={fmt.title}
                      aria-pressed={selected}
                      onClick={() => {
                        if (activeNote.format !== fmt.value) {
                          updateField('format', fmt.value)
                          setPreview(false)
                        }
                      }}
                      className={`rounded-[5px] px-1.5 py-0.5 text-[10.5px] leading-none transition-all disabled:opacity-50 ${
                        selected
                          ? 'bg-white font-semibold text-brand-deep shadow-2xs'
                          : 'font-medium text-slate-500 hover:text-slate-800'
                      }`}
                    >
                      {fmt.label}
                    </button>
                  )
                })}
              </div>
            </div>
            <div className="flex items-center gap-3">
              {saved && (
                <>
                  <a
                    href={`/api/notes/${activeNote.id}/download`}
                    aria-label="Download saved file"
                    className="font-medium text-slate-600 transition-colors hover:text-brand-deep"
                  >
                    Download
                  </a>
                  <button
                    type="button"
                    onClick={() => remove(activeNote)}
                    disabled={busy}
                    aria-label="Delete note"
                    className="font-medium text-slate-500 transition-colors hover:text-rose-600"
                  >
                    Delete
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
