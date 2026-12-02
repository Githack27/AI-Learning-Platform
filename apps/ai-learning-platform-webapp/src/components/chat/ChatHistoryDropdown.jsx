import { useCallback, useEffect, useRef, useState } from 'react'
import { api } from '../../lib/api.js'
import { useDismissOnOutside } from '../ui/useDismissOnOutside.js'

function HistoryIcon({ name, size = 15 }) {
  const paths = {
    chevronDown: <path d="m7 10 5 5 5-5" />,
    plus: (
      <>
        <path d="M12 5v14" />
        <path d="M5 12h14" />
      </>
    ),
    search: (
      <>
        <circle cx="11" cy="11" r="6.5" />
        <path d="m16 16 4 4" />
      </>
    ),
    message: (
      <path d="M5.5 6.5A2.5 2.5 0 0 1 8 4h8a2.5 2.5 0 0 1 2.5 2.5v6.5A2.5 2.5 0 0 1 16 15.5h-5.5L6.5 19v-3.5A2.5 2.5 0 0 1 5.5 13V6.5Z" />
    ),
  }

  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.6"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      {paths[name]}
    </svg>
  )
}

/**
 * Header dropdown trigger ("Personal Assistant") with inline "+" action and
 * searchable chat-history popover matching the modern assistant header design.
 */
export default function ChatHistoryDropdown({
  conversations,
  activeId,
  onSelectConversation,
  onNewConversation,
}) {
  const [open, setOpen] = useState(false)
  const [query, setQuery] = useState('')
  const [matches, setMatches] = useState([])
  const [searching, setSearching] = useState(false)
  const [searchError, setSearchError] = useState('')
  const rootRef = useRef(null)
  const searchRef = useRef(null)

  const close = useCallback(() => setOpen(false), [])
  useDismissOnOutside(open, close, [rootRef])

  const normalizedQuery = query.trim().toLowerCase()
  const filtered = normalizedQuery ? matches : conversations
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
              dateLabel: new Date(row.updatedAt).toLocaleDateString('en-IN'),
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

  const toggleMenu = () => {
    setOpen((prev) => {
      const next = !prev
      if (next) {
        setQuery('')
        requestAnimationFrame(() => searchRef.current?.focus())
      }
      return next
    })
  }

  const handleNewConversation = () => {
    setOpen(false)
    onNewConversation()
  }

  const handleSelect = (id) => {
    setOpen(false)
    onSelectConversation(id)
  }

  return (
    <div ref={rootRef} className="inline-flex items-center gap-1">
      <div className="relative">
        <button
          type="button"
          className={`inline-flex h-7.5 items-center gap-2 rounded-lg px-2.5 text-[13px] font-semibold whitespace-nowrap transition-colors ${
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
            <span className="inline-grid h-[18px] min-w-[18px] place-items-center rounded-full bg-brand-deep px-1.5 text-[11px] leading-none font-semibold text-white tabular-nums">
              {conversations.length}
            </span>
          )}
          <HistoryIcon name="chevronDown" size={14} />
        </button>

        {open && (
          <div
            className="absolute top-[calc(100%+8px)] left-0 z-30 flex max-h-[min(460px,calc(100svh-120px))] w-[min(284px,calc(100vw-28px))] flex-col gap-2.5 rounded-2xl border border-slate-200/90 bg-white p-2.5 shadow-xl shadow-slate-900/10 ring-1 ring-slate-950/5"
            role="dialog"
            aria-label="Chat histories"
          >
            <button
              type="button"
              className="inline-flex h-9 shrink-0 items-center justify-center gap-2 rounded-xl bg-gradient-to-b from-[#252275] to-brand-deep px-3 text-[13px] font-semibold text-white shadow-xs transition-all hover:from-[#2d298a] hover:to-[#24206e] active:scale-[0.99]"
              onClick={handleNewConversation}
            >
              <HistoryIcon name="plus" size={15} />
              <span>New conversation</span>
            </button>

            <div className="flex h-9 shrink-0 items-center gap-2 rounded-xl border border-slate-200/90 bg-slate-50/80 px-2.5 text-slate-400 transition-all focus-within:border-brand/60 focus-within:bg-white focus-within:ring-3 focus-within:ring-brand/10">
              <HistoryIcon name="search" size={14} />
              <input
                ref={searchRef}
                type="search"
                className="min-w-0 flex-1 border-0 bg-transparent p-0 text-[13px] text-slate-900 placeholder:text-slate-400 focus:outline-none"
                aria-label="Search conversations"
                placeholder="Search titles or messages"
                value={query}
                onChange={(e) => {
                  setQuery(e.target.value)
                  setMatches([])
                }}
              />
            </div>

            <nav
              className="flex min-h-0 flex-1 flex-col gap-1 overflow-y-auto"
              aria-label="Conversations"
            >
              {normalizedQuery && searching ? (
                <p role="status" className="px-2 py-4 text-xs text-slate-500">
                  Searching saved conversations...
                </p>
              ) : searchError && normalizedQuery ? (
                <p role="alert" className="px-2 py-4 text-xs text-rose-700">
                  {searchError}
                </p>
              ) : !normalizedQuery && conversations.length === 0 ? (
                <p className="m-0 px-2 py-4 text-center text-xs text-slate-500">
                  No conversations yet.
                </p>
              ) : filtered.length === 0 ? (
                <p className="m-0 px-2 py-4 text-center text-xs text-slate-500">
                  No matching conversations.
                </p>
              ) : (
                <>
                  <span className="px-2 pt-1.5 pb-0.5 text-[10.5px] font-semibold tracking-wider text-slate-400 uppercase">
                    RECENT
                  </span>
                  <ul className="m-0 flex list-none flex-col gap-0.5 p-0">
                    {filtered.map((item) => {
                      const isActive = item.id === activeId
                      return (
                        <li key={item.id}>
                          <button
                            type="button"
                            className={`flex w-full items-start gap-2.5 rounded-xl px-2.5 py-2 text-left transition-colors ${
                              isActive
                                ? 'bg-indigo-50/80'
                                : 'hover:bg-slate-100/75'
                            }`}
                            aria-current={isActive ? 'page' : undefined}
                            onClick={() => handleSelect(item.id)}
                          >
                            <span className="mt-0.5 shrink-0 text-slate-400">
                              <HistoryIcon name="message" size={14} />
                            </span>
                            <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                              <span className="flex min-w-0 items-center gap-1.5">
                                <span className="truncate text-[13px] font-medium text-slate-800">
                                  {item.title}
                                </span>
                                {isActive && (
                                  <span
                                    className="size-1.5 shrink-0 rounded-full bg-brand-deep"
                                    aria-hidden="true"
                                  />
                                )}
                              </span>
                              <span className="text-[11px] text-slate-400">
                                {item.dateLabel}
                              </span>
                            </span>
                          </button>
                        </li>
                      )
                    })}
                  </ul>
                </>
              )}
            </nav>
          </div>
        )}
      </div>

      <button
        type="button"
        className="grid size-7 place-items-center rounded-lg text-slate-500 transition-colors hover:bg-slate-100 hover:text-slate-900"
        onClick={handleNewConversation}
        aria-label="New conversation"
        title="New conversation"
      >
        <HistoryIcon name="plus" size={15} />
      </button>
    </div>
  )
}
