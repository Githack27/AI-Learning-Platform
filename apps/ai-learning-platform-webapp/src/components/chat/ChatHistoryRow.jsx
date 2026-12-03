import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'

export function HistoryIcon({ name, size = 16, strokeWidth = 1.65 }) {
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
      <path d="M4.5 6.5A2.5 2.5 0 0 1 7 4h10a2.5 2.5 0 0 1 2.5 2.5v7A2.5 2.5 0 0 1 17 16h-6.2L6.5 20v-4A2.5 2.5 0 0 1 4.5 13.5v-7Z" />
    ),
    pin: (
      <>
        <path d="M15 4.5 19.5 9l-1.4 1.4-.9-.5-3.2 3.2.5 2.4-1.3 1.3-3.1-3.1-4.1 4.1-1-1 4.1-4.1-3.1-3.1 1.3-1.3 2.4.5 3.2-3.2-.5-.9L15 4.5Z" />
      </>
    ),
    pinFilled: (
      <path
        d="M15 4.5 19.5 9l-1.4 1.4-.9-.5-3.2 3.2.5 2.4-1.3 1.3-3.1-3.1-4.1 4.1-1-1 4.1-4.1-3.1-3.1 1.3-1.3 2.4.5 3.2-3.2-.5-.9L15 4.5Z"
        fill="currentColor"
      />
    ),
    edit: (
      <>
        <path d="M16.5 4.5a2.1 2.1 0 0 1 3 3L8 19l-4 1 1-4L16.5 4.5Z" />
        <path d="m14.5 6.5 3 3" />
      </>
    ),
    export: (
      <>
        <path d="M12 4.5v10" />
        <path d="m8 11 4 4 4-4" />
        <path d="M5 16.5v2a1.5 1.5 0 0 0 1.5 1.5h11a1.5 1.5 0 0 0 1.5-1.5v-2" />
      </>
    ),
    close: (
      <>
        <path d="M17 7 7 17" />
        <path d="m7 7 10 10" />
      </>
    ),
    check: <path d="m5 12.5 4.5 4.5 9.5-9.5" />,
  }

  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={strokeWidth}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      {paths[name]}
    </svg>
  )
}

function ActionIconButton({
  label,
  onClick,
  disabled = false,
  active = false,
  danger = false,
  children,
}) {
  const buttonRef = useRef(null)
  const [tipPos, setTipPos] = useState(null)

  const showTip = () => {
    const rect = buttonRef.current?.getBoundingClientRect()
    if (!rect || (rect.width === 0 && rect.height === 0)) return
    const margin = 80
    const x = Math.min(
      Math.max(rect.left + rect.width / 2, margin),
      window.innerWidth - margin,
    )
    const placeBelow = rect.top < 36
    setTipPos({
      x,
      y: placeBelow ? rect.bottom + 6 : rect.top - 6,
      placeBelow,
    })
  }

  const hideTip = () => setTipPos(null)

  return (
    <>
      <button
        ref={buttonRef}
        type="button"
        aria-label={label}
        disabled={disabled}
        onMouseEnter={showTip}
        onMouseLeave={hideTip}
        onFocus={showTip}
        onBlur={hideTip}
        onClick={(event) => {
          event.stopPropagation()
          hideTip()
          onClick?.(event)
        }}
        className={`grid size-7 place-items-center rounded-lg transition-colors disabled:opacity-45 ${
          danger
            ? 'text-slate-500 hover:bg-rose-50 hover:text-rose-600'
            : active
              ? 'text-slate-800 hover:bg-slate-200/80'
              : 'text-slate-500 hover:bg-slate-200/80 hover:text-slate-900'
        }`}
      >
        {children}
      </button>
      {tipPos &&
        typeof document !== 'undefined' &&
        createPortal(
          <span
            role="tooltip"
            style={{ left: tipPos.x, top: tipPos.y }}
            className={`pointer-events-none fixed z-50 -translate-x-1/2 rounded-md bg-slate-900 px-2 py-1 text-[11.5px] font-medium whitespace-nowrap text-white shadow-md ${
              tipPos.placeBelow ? '' : '-translate-y-full'
            }`}
          >
            {label}
          </span>,
          document.body,
        )}
    </>
  )
}

/**
 * Single conversation entry supporting centered chat/checkbox hover swap,
 * inline rename, pin toggle, Markdown export, and single delete.
 */
export default function ChatHistoryRow({
  item,
  isActive,
  isSelected,
  selectionMode,
  isEditing,
  editingTitle,
  onEditingTitleChange,
  onStartEdit,
  onSaveEdit,
  onCancelEdit,
  onSelect,
  onToggleSelect,
  onPin,
  onExport,
  onDelete,
  busy = false,
}) {
  const editInputRef = useRef(null)
  const skipBlurSave = useRef(false)
  const isPending = String(item.id || '').startsWith('pending-')

  useEffect(() => {
    if (isEditing) {
      skipBlurSave.current = false
      requestAnimationFrame(() => {
        editInputRef.current?.focus()
        editInputRef.current?.select()
      })
    }
  }, [isEditing])

  const submitEdit = (event) => {
    event?.preventDefault()
    if (!isEditing) return
    const next = editingTitle.trim()
    if (next && next !== item.title) onSaveEdit(item.id, next)
    else onCancelEdit()
  }

  return (
    <li>
      <div
        className={`group relative flex w-full items-center gap-3 rounded-xl px-3 py-2.5 transition-colors ${
          isSelected
            ? 'bg-[#eaf0f7]'
            : isActive
              ? 'bg-indigo-50/85'
              : 'hover:bg-slate-100/85 focus-within:bg-slate-100/85'
        }`}
      >
        <div className="relative flex size-6 shrink-0 items-center justify-center self-center">
          <span
            aria-hidden="true"
            className={`pointer-events-none flex items-center justify-center text-slate-500 transition-opacity ${
              selectionMode
                ? 'opacity-0'
                : 'opacity-100 group-hover:opacity-0 group-focus-within:opacity-0'
            }`}
          >
            <HistoryIcon name="message" size={20} />
          </span>
          <label
            className={`absolute inset-0 flex cursor-pointer items-center justify-center transition-opacity ${
              selectionMode
                ? 'opacity-100'
                : 'opacity-0 group-hover:opacity-100 group-focus-within:opacity-100'
            }`}
          >
            <input
              type="checkbox"
              aria-label={`Select ${item.title}`}
              checked={isSelected}
              disabled={busy || isPending}
              onChange={() => onToggleSelect(item.id)}
              onClick={(event) => event.stopPropagation()}
              className="peer sr-only"
            />
            <span
              aria-hidden="true"
              className={`grid size-[18px] place-items-center rounded-[5px] border transition-colors peer-focus-visible:ring-2 peer-focus-visible:ring-brand/40 ${
                isSelected
                  ? 'border-brand-deep bg-brand-deep text-white'
                  : 'border-slate-300 bg-white text-transparent hover:border-slate-400'
              }`}
            >
              <HistoryIcon name="check" size={12} strokeWidth={2.5} />
            </span>
          </label>
        </div>

        <div className="min-w-0 flex-1">
          {isEditing ? (
            <form onSubmit={submitEdit} className="flex flex-col gap-0.5">
              <input
                ref={editInputRef}
                type="text"
                aria-label="Edit conversation title"
                value={editingTitle}
                maxLength={120}
                onChange={(event) => onEditingTitleChange(event.target.value)}
                onKeyDown={(event) => {
                  if (event.key === 'Escape') {
                    event.stopPropagation()
                    skipBlurSave.current = true
                    onCancelEdit()
                  }
                }}
                onBlur={() => {
                  if (skipBlurSave.current) {
                    skipBlurSave.current = false
                    return
                  }
                  submitEdit()
                }}
                className="w-full rounded-lg border border-brand/60 bg-white px-2 py-0.5 text-[14px] font-medium text-slate-900 focus:ring-2 focus:ring-brand/15 focus:outline-none"
              />
              <span className="text-[12px] text-slate-500">
                {item.dateLabel}
              </span>
            </form>
          ) : (
            <button
              type="button"
              className="flex w-full min-w-0 flex-col items-start gap-0.5 text-left"
              aria-current={isActive ? 'page' : undefined}
              onClick={() =>
                selectionMode ? onToggleSelect(item.id) : onSelect(item.id)
              }
            >
              <span className="flex w-full min-w-0 items-center gap-1.5">
                <span className="truncate text-[14.5px] leading-snug font-medium text-slate-900">
                  {item.title}
                </span>
                {isActive && (
                  <span
                    className="size-1.5 shrink-0 rounded-full bg-brand-deep"
                    aria-hidden="true"
                  />
                )}
              </span>
              <span className="text-[12px] leading-tight text-slate-500">
                {item.dateLabel}
              </span>
            </button>
          )}
        </div>

        {!selectionMode && !isEditing && !isPending && (
          <div className="hidden shrink-0 items-center gap-0.5 group-hover:flex group-focus-within:flex">
            <ActionIconButton
              label={item.pinned ? 'Unpin the chat' : 'Pin the chat'}
              active={item.pinned}
              disabled={busy}
              onClick={() => onPin(item.id)}
            >
              <HistoryIcon
                name={item.pinned ? 'pinFilled' : 'pin'}
                size={15}
              />
            </ActionIconButton>
            <ActionIconButton
              label="Edit"
              disabled={busy}
              onClick={() => onStartEdit(item)}
            >
              <HistoryIcon name="edit" size={15} />
            </ActionIconButton>
            <ActionIconButton
              label="Export as Markdown"
              disabled={busy}
              onClick={() => onExport(item.id)}
            >
              <HistoryIcon name="export" size={15} />
            </ActionIconButton>
            <ActionIconButton
              label="Delete"
              danger
              disabled={busy}
              onClick={() => onDelete(item.id)}
            >
              <HistoryIcon name="close" size={15} />
            </ActionIconButton>
          </div>
        )}
      </div>
    </li>
  )
}
