import { useCallback, useEffect, useRef, useState } from 'react'
import { api } from '../../lib/api.js'
import { useDismissOnOutside } from '../ui/useDismissOnOutside.js'
import ChatHistoryRow, { HistoryIcon } from './ChatHistoryRow.jsx'

const sortTime = (value) => (value ? new Date(value).getTime() || 0 : 0)

/**
 * Header dropdown trigger ("Personal Assistant") with inline "+" action and
 * searchable chat-history popover with Pinned/Older groups, row hover actions,
 * and multi-select bulk deletion.
 */
export default function ChatHistoryDropdown({
  conversations = [],
  activeId,
  busy = false,
  onSelectConversation,
  onNewConversation,
  onTogglePin,
  onRenameConversation,
  onExportConversation,
  onDeleteConversation,
  onBulkDeleteConversations,
}) {
  const [open, setOpen] = useState(false)
  const [query, setQuery] = useState('')
  const [matches, setMatches] = useState([])
  const [searching, setSearching] = useState(false)
  const [searchError, setSearchError] = useState('')
  const [selectedIds, setSelectedIds] = useState([])
  const [editingId, setEditingId] = useState(null)
  const [editingTitle, setEditingTitle] = useState('')
  const [mutating, setMutating] = useState(false)
  const [bulkDeleting, setBulkDeleting] = useState(false)
  const rootRef = useRef(null)
  const searchRef = useRef(null)

  const close = useCallback(() => {
    setOpen(false)
    setSelectedIds([])
    setEditingId(null)
    setEditingTitle('')
  }, [])
  useDismissOnOutside(open, close, [rootRef], { escape: !editingId })

  const normalizedQuery = query.trim().toLowerCase()
  const conversationById = new Map(conversations.map((item) => [item.id, item]))
  const filtered = normalizedQuery
    ? matches.map((match) => {
        const live = conversationById.get(match.id)
        return live ? { ...match, ...live } : match
      })
    : conversations

  useEffect(() => {
    if (!open || !normalizedQuery) return
    let live = true
    const abort = new AbortController()
    const timer = setTimeout(async () => {
      setSearching(true)
      setSearchError('')
      try {
        const rows = await api(
          '/assistant/conversations/search?q=' +
            encodeURIComponent(normalizedQuery),
          {
            signal: AbortSignal.any([abort.signal, AbortSignal.timeout(15000)]),
          },
        )
        if (live)
          setMatches(
            rows.map((row) => ({
              ...row,
              pinned: Boolean(row.pinned || row.pinnedAt),
              pinnedAt: row.pinnedAt || null,
              dateLabel: new Intl.DateTimeFormat('en-GB', {
                day: 'numeric',
                month: 'short',
              }).format(new Date(row.updatedAt || Date.now())),
            })),
          )
      } catch (error) {
        if (live) setSearchError(error.message)
      } finally {
        if (live) setSearching(false)
      }
    }, 350)
    return () => {
      live = false
      clearTimeout(timer)
      abort.abort()
    }
  }, [open, normalizedQuery])

  const filteredIds = new Set(filtered.map((item) => item.id))
  const activeSelectedIds = selectedIds.filter((id) => filteredIds.has(id))
  const selectionMode = activeSelectedIds.length > 0
  const selectedSet = new Set(activeSelectedIds)

  const pinnedItems = filtered
    .filter((item) => item.pinned)
    .sort(
      (a, b) =>
        sortTime(b.pinnedAt) - sortTime(a.pinnedAt) ||
        sortTime(b.updatedAt) - sortTime(a.updatedAt),
    )
  const otherItems = filtered
    .filter((item) => !item.pinned)
    .sort((a, b) =>
      normalizedQuery ? 0 : sortTime(b.updatedAt) - sortTime(a.updatedAt),
    )

  const toggleMenu = () => {
    if (open) {
      close()
      return
    }
    setOpen(true)
    setQuery('')
    setSelectedIds([])
    setEditingId(null)
    setEditingTitle('')
    requestAnimationFrame(() => searchRef.current?.focus())
  }

  const handleNewConversation = () => {
    close()
    onNewConversation()
  }

  const handleSelect = (id) => {
    close()
    onSelectConversation(id)
  }

  const toggleSelectId = (id) => {
    setSelectedIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id],
    )
  }

  const actionBusy = busy || mutating || bulkDeleting

  const handlePin = async (id) => {
    if (!onTogglePin || actionBusy) return
    setMutating(true)
    try {
      const updated = await onTogglePin(id)
      if (updated) {
        setMatches((prev) =>
          prev.map((row) => (row.id === id ? { ...row, ...updated } : row)),
        )
      }
    } catch {
      /* Error banner handled by useChatState. */
    } finally {
      setMutating(false)
    }
  }

  const handleStartEdit = (item) => {
    setEditingId(item.id)
    setEditingTitle(item.title || '')
  }

  const handleSaveEdit = async (id, nextTitle) => {
    setEditingId(null)
    setEditingTitle('')
    if (!onRenameConversation || actionBusy) return
    setMutating(true)
    try {
      const updated = await onRenameConversation(id, nextTitle)
      const resolvedTitle = updated?.title || nextTitle
      setMatches((prev) =>
        prev.map((row) =>
          row.id === id ? { ...row, title: resolvedTitle } : row,
        ),
      )
    } catch {
      /* Error banner handled by useChatState. */
    } finally {
      setMutating(false)
    }
  }

  const handleExport = async (id) => {
    if (!onExportConversation || actionBusy) return
    setMutating(true)
    try {
      await onExportConversation(id)
    } catch {
      /* Error banner handled by useChatState. */
    } finally {
      setMutating(false)
    }
  }

  const handleDelete = async (id) => {
    if (!onDeleteConversation || actionBusy) return
    setMutating(true)
    try {
      await onDeleteConversation(id)
      setMatches((prev) => prev.filter((row) => row.id !== id))
      setSelectedIds((prev) => prev.filter((item) => item !== id))
    } catch {
      /* Error banner handled by useChatState. */
    } finally {
      setMutating(false)
    }
  }

  const handleBulkDelete = async () => {
    if (!onBulkDeleteConversations || !activeSelectedIds.length || actionBusy)
      return
    setBulkDeleting(true)
    try {
      const targets = [...activeSelectedIds]
      await onBulkDeleteConversations(targets)
      const removed = new Set(targets)
      setMatches((prev) => prev.filter((row) => !removed.has(row.id)))
      setSelectedIds([])
    } catch {
      /* Error banner handled by useChatState. */
    } finally {
      setBulkDeleting(false)
    }
  }

  const renderSection = (heading, items) => {
    if (!items.length) return null
    return (
      <div className="flex flex-col gap-0.5">
        <span className="px-3 pt-2 pb-1 text-[11px] font-semibold tracking-wider text-slate-500 uppercase">
          {heading}
        </span>
        <ul className="m-0 flex list-none flex-col gap-0.5 p-0">
          {items.map((item) => (
            <ChatHistoryRow
              key={item.id}
              item={item}
              isActive={item.id === activeId}
              isSelected={selectedSet.has(item.id)}
              selectionMode={selectionMode}
              isEditing={editingId === item.id}
              editingTitle={editingId === item.id ? editingTitle : ''}
              onEditingTitleChange={setEditingTitle}
              onStartEdit={handleStartEdit}
              onSaveEdit={handleSaveEdit}
              onCancelEdit={() => {
                setEditingId(null)
                setEditingTitle('')
              }}
              onSelect={handleSelect}
              onToggleSelect={toggleSelectId}
              onPin={handlePin}
              onExport={handleExport}
              onDelete={handleDelete}
              busy={actionBusy}
            />
          ))}
        </ul>
      </div>
    )
  }

  return (
    <div ref={rootRef} className="inline-flex items-center gap-1.5">
      <div className="relative">
        <button
          type="button"
          className={`inline-flex h-8.5 items-center gap-2 rounded-lg px-2.5 text-[14.5px] font-semibold whitespace-nowrap transition-colors ${
            open
              ? 'bg-indigo-50/90 text-brand-deep'
              : 'text-slate-800 hover:bg-slate-100/80'
          }`}
          aria-expanded={open}
          aria-haspopup="dialog"
          onClick={toggleMenu}
        >
          <span>Personal Assistant</span>
          {conversations.length > 0 && (
            <span className="inline-grid h-5 min-w-5 place-items-center rounded-full bg-brand-deep px-1.5 text-xs leading-none font-semibold text-white tabular-nums">
              {conversations.length}
            </span>
          )}
          <HistoryIcon name="chevronDown" size={16} />
        </button>

        {open && (
          <div
            className="absolute top-[calc(100%+8px)] left-0 z-30 flex max-h-[min(520px,calc(100svh-120px))] w-[min(344px,calc(100vw-28px))] flex-col gap-2.5 rounded-2xl border border-slate-200/90 bg-white p-3 shadow-xl shadow-slate-900/10 ring-1 ring-slate-950/5"
            role="dialog"
            aria-label="Chat histories"
          >
            <button
              type="button"
              className="inline-flex h-10.5 shrink-0 items-center justify-center gap-2 rounded-xl bg-gradient-to-b from-[#231f73] to-brand-deep px-3.5 text-[14.5px] font-semibold text-white shadow-xs transition-all hover:from-[#2b2787] hover:to-[#24206e] active:scale-[0.99]"
              onClick={handleNewConversation}
            >
              <HistoryIcon name="plus" size={17} />
              <span>New conversation</span>
            </button>

            <div className="flex h-10 shrink-0 items-center gap-2.5 rounded-xl border border-slate-200/90 bg-white px-3 text-slate-400 transition-all focus-within:border-brand/60 focus-within:ring-3 focus-within:ring-brand/10">
              <HistoryIcon name="search" size={16} />
              <input
                ref={searchRef}
                type="search"
                className="min-w-0 flex-1 border-0 bg-transparent p-0 text-[14px] text-slate-900 placeholder:text-slate-400 focus:outline-none"
                aria-label="Search conversations"
                placeholder="Search conversations"
                value={query}
                onChange={(e) => {
                  setQuery(e.target.value)
                  setMatches([])
                }}
              />
            </div>

            {selectionMode && (
              <div className="flex shrink-0 items-center justify-between gap-2 border-b border-slate-100 pb-2.5">
                <div className="flex items-center gap-2 text-slate-600">
                  <button
                    type="button"
                    aria-label="Clear selected conversations"
                    disabled={actionBusy}
                    onClick={() => setSelectedIds([])}
                    className="grid size-7 place-items-center rounded-lg text-slate-500 transition-colors hover:bg-slate-100 hover:text-slate-900 disabled:opacity-45"
                  >
                    <HistoryIcon name="close" size={16} />
                  </button>
                  <span className="text-[14px] font-medium text-slate-600 tabular-nums">
                    {activeSelectedIds.length} selected
                  </span>
                </div>
                <button
                  type="button"
                  disabled={actionBusy}
                  onClick={handleBulkDelete}
                  className="rounded-xl border border-rose-200 bg-rose-50/90 px-3.5 py-1.5 text-[14px] font-medium text-rose-600 transition-colors hover:border-rose-300 hover:bg-rose-100 disabled:opacity-50"
                >
                  {bulkDeleting ? 'Deleting...' : 'Delete selected'}
                </button>
              </div>
            )}

            <nav
              className="flex min-h-0 flex-1 flex-col gap-1 overflow-y-auto"
              aria-label="Conversations"
            >
              {normalizedQuery && searching ? (
                <p role="status" className="px-3 py-4 text-[13px] text-slate-500">
                  Searching saved conversations...
                </p>
              ) : searchError && normalizedQuery ? (
                <p role="alert" className="px-3 py-4 text-[13px] text-rose-700">
                  {searchError}
                </p>
              ) : !normalizedQuery && conversations.length === 0 ? (
                <p className="m-0 px-3 py-4 text-center text-[13px] text-slate-500">
                  No conversations yet.
                </p>
              ) : filtered.length === 0 ? (
                <p className="m-0 px-3 py-4 text-center text-[13px] text-slate-500">
                  No matching conversations.
                </p>
              ) : (
                <>
                  {renderSection('PINNED', pinnedItems)}
                  {renderSection(
                    pinnedItems.length > 0 ? 'OLDER' : 'RECENT',
                    otherItems,
                  )}
                </>
              )}
            </nav>
          </div>
        )}
      </div>

      <button
        type="button"
        className="grid size-8 place-items-center rounded-lg text-slate-500 transition-colors hover:bg-slate-100 hover:text-slate-900"
        onClick={handleNewConversation}
        aria-label="New conversation"
        title="New conversation"
      >
        <HistoryIcon name="plus" size={18} />
      </button>
    </div>
  )
}
