export const NOTES_STORAGE_KEY = 'ai_learning_platform_notes_v1'
export const NOTES_UNSAVED_KEY = 'ai_learning_platform_unsaved_note_v1'

export function createBlankNote(id = 'draft-note') {
  return {
    id,
    title: '',
    topic: '',
    content: '',
    updatedAt: '',
  }
}

export function readStoredNotes() {
  try {
    const raw = window.localStorage.getItem(NOTES_STORAGE_KEY)
    if (!raw) return []
    const parsed = JSON.parse(raw)
    return Array.isArray(parsed) ? parsed : []
  } catch {
    return []
  }
}

export function persistNotes(notes) {
  try {
    window.localStorage.setItem(NOTES_STORAGE_KEY, JSON.stringify(notes))
    window.dispatchEvent(new Event('notes-updated'))
  } catch {
    /* Ignore storage errors in restricted environments. */
  }
}

export function readUnsavedNote() {
  try {
    const raw = window.localStorage.getItem(NOTES_UNSAVED_KEY)
    if (!raw) return null
    const parsed = JSON.parse(raw)
    if (!parsed || typeof parsed !== 'object') return null
    const hasContent =
      String(parsed.title || '').trim() ||
      String(parsed.topic || '').trim() ||
      String(parsed.content || '').trim()
    return hasContent ? parsed : null
  } catch {
    return null
  }
}

export function persistUnsavedNote(note) {
  try {
    const hasContent =
      String(note?.title || '').trim() ||
      String(note?.topic || '').trim() ||
      String(note?.content || '').trim()
    if (!hasContent) {
      window.localStorage.removeItem(NOTES_UNSAVED_KEY)
    } else {
      window.localStorage.setItem(NOTES_UNSAVED_KEY, JSON.stringify(note))
    }
    window.dispatchEvent(new Event('notes-updated'))
  } catch {
    /* Ignore storage errors in restricted environments. */
  }
}

export function clearUnsavedNote() {
  try {
    window.localStorage.removeItem(NOTES_UNSAVED_KEY)
    window.dispatchEvent(new Event('notes-updated'))
  } catch {
    /* Ignore storage errors in restricted environments. */
  }
}
