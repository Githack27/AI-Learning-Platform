import { api } from '../../../lib/api.js'
const draftKey = (userId) => `ai_learning_platform_note_draft_v2:${userId}`
const legacyKey = 'ai_learning_platform_notes_v1'
const legacyDraftKey = 'ai_learning_platform_unsaved_note_v1'
const notify = () => window.dispatchEvent(new Event('notes-updated'))
export function createBlankNote() {
  return {
    id: crypto.randomUUID(),
    title: '',
    topic: '',
    content: '',
    format: 'txt',
    revision: null,
  }
}
export function readUnsavedNote(userId) {
  if (!userId) return null
  try {
    const note = JSON.parse(localStorage.getItem(draftKey(userId)))
    return note &&
      typeof note.content === 'string' &&
      typeof note.title === 'string' &&
      typeof note.topic === 'string' &&
      /^[0-9a-f-]{36}$/i.test(note.id) &&
      ['txt', 'md'].includes(note.format)
      ? note
      : null
  } catch {
    return null
  }
}
export function persistUnsavedNote(note, userId) {
  if (!userId) return
  try {
    if ([note.title, note.topic, note.content].some((value) => value.trim()))
      localStorage.setItem(draftKey(userId), JSON.stringify(note))
    else localStorage.removeItem(draftKey(userId))
    notify()
  } catch {
    /* A storage failure never counts as a backend save. */
  }
}
export function clearUnsavedNote(userId) {
  if (!userId) return
  try {
    localStorage.removeItem(draftKey(userId))
    notify()
  } catch {
    /* Browser storage may be disabled. */
  }
}
export const notesApi = {
  list: (signal) => api('/notes', { signal }),
  get: (id, signal) => api(`/notes/${encodeURIComponent(id)}`, { signal }),
  async save(note) {
    const saved = await api(`/notes/${encodeURIComponent(note.id)}`, {
      method: 'PUT',
      body: {
        title: note.title,
        topic: note.topic,
        content: note.content,
        format: note.format,
        revision: note.revision,
      },
    })
    notify()
    return saved
  },
  async remove(note) {
    await api(`/notes/${encodeURIComponent(note.id)}`, {
      method: 'DELETE',
      body: { revision: note.revision },
    })
    notify()
  },
}
// The old browser store was shared between accounts. Only import it explicitly.
export function readLegacyNotes() {
  try {
    const values = JSON.parse(localStorage.getItem(legacyKey)) || []
    if (!Array.isArray(values)) return []
    const draft = JSON.parse(localStorage.getItem(legacyDraftKey))
    if (
      draft &&
      typeof draft.content === 'string' &&
      [draft.title, draft.topic, draft.content].some(
        (value) => typeof value === 'string' && value.trim(),
      ) &&
      !values.some(
        (note) =>
          note.content === draft.content &&
          note.title === draft.title &&
          note.topic === draft.topic,
      )
    )
      values.push({ ...draft, legacyDraft: true })
    const notes = values
      .filter((note) => note && typeof note.content === 'string')
      .slice(0, 500)
      .map((note) => ({
        ...note,
        importId: note.importId || crypto.randomUUID(),
      }))
    localStorage.setItem(legacyKey, JSON.stringify(notes))
    return notes
  } catch {
    return []
  }
}
export function removeLegacyNote(importId) {
  const previous = readLegacyNotes()
  const removed = previous.find((note) => note.importId === importId)
  const draft = JSON.parse(localStorage.getItem(legacyDraftKey))
  if (
    removed?.legacyDraft ||
    (draft &&
      draft.title === removed?.title &&
      draft.topic === removed?.topic &&
      draft.content === removed?.content)
  )
    localStorage.removeItem(legacyDraftKey)
  const notes = previous.filter((note) => note.importId !== importId)
  localStorage.setItem(legacyKey, JSON.stringify(notes))
}
