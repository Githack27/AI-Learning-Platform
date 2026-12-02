import { useState } from 'react'
import {
  clearUnsavedNote,
  createBlankNote,
  persistNotes,
  persistUnsavedNote,
  readStoredNotes,
  readUnsavedNote,
} from './notesStorage.js'

function countWords(text) {
  const trimmed = text.trim()
  if (!trimmed) return 0
  return trimmed.split(/\s+/).length
}

function formatSavedTime(date) {
  return date.toLocaleString('en-US', {
    month: 'short',
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  })
}

export default function NotesPage() {
  const [savedNotes, setSavedNotes] = useState(readStoredNotes)
  const [initialDraft] = useState(readUnsavedNote)
  const [activeNote, setActiveNote] = useState(
    () => initialDraft ?? savedNotes[0] ?? createBlankNote(),
  )
  const [dirty, setDirty] = useState(() => Boolean(initialDraft))
  const [saveNotice, setSaveNotice] = useState('')
  const [searchQuery, setSearchQuery] = useState('')

  const visibleNotes = savedNotes.filter((note) => {
    const q = searchQuery.trim().toLowerCase()
    if (!q) return true
    return (
      note.title.toLowerCase().includes(q) ||
      note.topic.toLowerCase().includes(q) ||
      note.content.toLowerCase().includes(q)
    )
  })

  const wordCount = countWords(activeNote.content)
  const isSavedNote = savedNotes.some((n) => n.id === activeNote.id)

  function handleSaveNote() {
    const hasContent =
      activeNote.title.trim() ||
      activeNote.topic.trim() ||
      activeNote.content.trim()
    if (!hasContent) return

    const nowLabel = formatSavedTime(new Date())
    const finalId =
      activeNote.id === 'draft-note'
        ? `note-${Date.now()}`
        : activeNote.id
    const finalizedNote = {
      ...activeNote,
      id: finalId,
      title: activeNote.title.trim() || 'Untitled note',
      updatedAt: nowLabel,
    }

    setSavedNotes((prev) => {
      const exists = prev.some((n) => n.id === finalId)
      const next = exists
        ? prev.map((n) => (n.id === finalId ? finalizedNote : n))
        : [finalizedNote, ...prev]
      persistNotes(next)
      return next
    })
    setActiveNote(finalizedNote)
    clearUnsavedNote()
    setDirty(false)
    setSaveNotice(`Saved · ${nowLabel}`)
  }

  function handleCreateNote() {
    clearUnsavedNote()
    setActiveNote(createBlankNote(`draft-${Date.now()}`))
    setDirty(false)
    setSaveNotice('')
  }

  function handleSelectNote(note) {
    clearUnsavedNote()
    setActiveNote(note)
    setDirty(false)
    setSaveNotice('')
  }

  function handleDeleteNote(noteId) {
    const next = savedNotes.filter((n) => n.id !== noteId)
    setSavedNotes(next)
    persistNotes(next)

    if (activeNote.id === noteId) {
      clearUnsavedNote()
      setActiveNote(next[0] ?? createBlankNote())
      setDirty(false)
      setSaveNotice('')
    }
  }

  function updateField(field, value) {
    const updated = { ...activeNote, [field]: value }
    setActiveNote(updated)
    persistUnsavedNote(updated)
    setDirty(true)
    setSaveNotice('')
  }

  function handleEditorKeyDown(event) {
    if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 's') {
      event.preventDefault()
      handleSaveNote()
    }
  }

  return (
    <div className="@container w-full space-y-4 p-5 sm:p-8">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 pb-3">
        <div className="flex items-baseline gap-3">
          <h1 className="font-display text-xl font-semibold tracking-tight text-slate-900">
            Notes
          </h1>
          <span className="text-xs text-slate-500 tabular-nums">
            {savedNotes.length} saved
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {(saveNotice || dirty) && (
            <span className="text-[11px] font-medium text-amber-800">
              {dirty ? 'Unsaved changes' : saveNotice}
            </span>
          )}
          <button
            type="button"
            onClick={handleCreateNote}
            className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 transition hover:border-amber-600 hover:text-amber-800"
          >
            + New
          </button>
          <button
            type="button"
            onClick={handleSaveNote}
            disabled={
              !activeNote.title.trim() &&
              !activeNote.topic.trim() &&
              !activeNote.content.trim()
            }
            className="rounded-lg bg-amber-600 px-3.5 py-1.5 text-xs font-semibold text-white transition hover:bg-amber-700 disabled:cursor-not-allowed disabled:bg-slate-200 disabled:text-slate-400"
          >
            Save note
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-4 @2xl:grid-cols-[230px_minmax(0,1fr)] @2xl:items-start">
        <aside
          aria-label="Saved notes list"
          className="rounded-xl border border-slate-200 bg-white p-3"
        >
          {savedNotes.length > 2 && (
            <input
              type="search"
              value={searchQuery}
              onChange={(event) => setSearchQuery(event.target.value)}
              placeholder="Filter notes..."
              aria-label="Filter saved notes"
              className="mb-2.5 w-full rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs text-slate-700 placeholder:text-slate-400 focus:border-amber-600 focus:bg-white focus:outline-none"
            />
          )}

          {savedNotes.length === 0 ? (
            <p className="px-1 py-2 text-xs text-slate-400">
              No saved notes yet
            </p>
          ) : visibleNotes.length === 0 ? (
            <p className="px-1 py-2 text-xs text-slate-400">No matches</p>
          ) : (
            <ul className="flex flex-row gap-2 overflow-x-auto pb-1 @2xl:flex-col @2xl:overflow-visible @2xl:pb-0">
              {visibleNotes.map((note) => {
                const selected = activeNote.id === note.id
                return (
                  <li key={note.id} className="min-w-[165px] shrink-0 @2xl:min-w-0">
                    <div
                      className={`group flex items-start justify-between gap-2 rounded-lg border px-2.5 py-2 transition ${
                        selected
                          ? 'border-amber-600 bg-amber-50/60'
                          : 'border-slate-200 bg-white hover:border-slate-300'
                      }`}
                    >
                      <button
                        type="button"
                        onClick={() => handleSelectNote(note)}
                        aria-pressed={selected}
                        className="min-w-0 flex-1 text-left"
                      >
                        <p className="truncate text-xs font-semibold text-slate-900">
                          {note.title || 'Untitled note'}
                        </p>
                        <p className="mt-0.5 truncate text-[10.5px] text-slate-400">
                          {note.topic || note.updatedAt || 'Saved'}
                        </p>
                      </button>

                      <button
                        type="button"
                        onClick={() => handleDeleteNote(note.id)}
                        aria-label={`Delete ${note.title || 'note'}`}
                        className="rounded px-1 text-xs font-semibold text-slate-400 transition hover:text-slate-800"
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
          onKeyDown={handleEditorKeyDown}
          className="overflow-hidden rounded-xl border border-amber-200/80 bg-[#fffef9] shadow-[0_1px_2px_rgba(15,23,42,0.03)]"
        >
          <div className="space-y-1.5 border-b border-amber-200/60 px-5 py-3.5">
            <input
              type="text"
              value={activeNote.title}
              onChange={(event) => updateField('title', event.target.value)}
              placeholder="Note title"
              aria-label="Note title"
              className="font-display w-full bg-transparent text-base font-semibold text-slate-900 placeholder:text-slate-400 focus:outline-none"
            />
            <input
              type="text"
              value={activeNote.topic}
              onChange={(event) => updateField('topic', event.target.value)}
              placeholder="Topic or subject"
              aria-label="Note topic"
              className="w-full bg-transparent text-xs text-slate-600 placeholder:text-slate-400 focus:outline-none"
            />
          </div>

          <div className="p-5">
            <textarea
              rows={13}
              value={activeNote.content}
              onChange={(event) => updateField('content', event.target.value)}
              placeholder="Write notes as you chat with your assistant..."
              aria-label="Note content"
              className="min-h-[280px] w-full resize-y bg-transparent text-[13.5px] leading-7 text-slate-800 placeholder:text-slate-400 focus:outline-none"
            />
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 border-t border-amber-200/60 bg-amber-50/30 px-5 py-2.5 text-[11px] text-slate-500">
            <span className="tabular-nums">
              {wordCount} {wordCount === 1 ? 'word' : 'words'} ·{' '}
              {activeNote.content.length} chars
            </span>
            <div className="flex items-center gap-3">
              {isSavedNote && (
                <button
                  type="button"
                  onClick={() => handleDeleteNote(activeNote.id)}
                  className="font-semibold text-slate-500 hover:text-slate-900"
                >
                  Delete note
                </button>
              )}
              <span className="text-slate-400">Ctrl+S to save</span>
            </div>
          </div>
        </section>
      </div>
    </div>
  )
}
