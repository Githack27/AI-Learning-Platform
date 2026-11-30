import {
  useEffect,
  useId,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from 'react'
import { createPortal } from 'react-dom'
import { useDismissOnOutside } from '../useDismissOnOutside.js'
import {
  errorClass,
  hintClass,
  labelClass,
  optionalBadgeClass,
} from '../styles.js'

const normalize = (text) =>
  String(text ?? '')
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .toLowerCase()
const optionValue = (option) => option.value ?? option.id
const optionLabel = (option) => option.label ?? option.name

function Mark({ checked = false }) {
  return (
    <svg
      width="15"
      height="15"
      viewBox="0 0 20 20"
      fill="none"
      aria-hidden="true"
    >
      {checked ? (
        <path
          d="m4 10 4 4 8-8"
          stroke="currentColor"
          strokeWidth="2"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      ) : (
        <path
          d="m6 8 4 4 4-4"
          stroke="currentColor"
          strokeWidth="1.6"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      )}
    </svg>
  )
}

// Shared behavior for the public SelectDropdown and MultiSelectDropdown controls.
export default function Dropdown({
  options = [],
  value,
  onChange,
  multiple = false,
  allowSearch = false,
  label,
  'aria-label': ariaLabel,
  compact = false,
  bare = false,
  menuMinWidth = 0,
  menuAlign = 'start',
  placeholder = 'Select an option',
  searchPlaceholder = 'Search options…',
  optional = false,
  required = false,
  disabled = false,
  error,
  hint,
  name,
}) {
  const id = useId()
  const root = useRef(null)
  const trigger = useRef(null)
  const popup = useRef(null)
  const search = useRef(null)
  const typeahead = useRef({ text: '', at: 0 })
  const [open, setOpen] = useState(false)
  const [query, setQuery] = useState('')
  const [active, setActive] = useState(null)
  const [position, setPosition] = useState({})
  const [invalid, setInvalid] = useState(false)
  const values = multiple
    ? (value ?? [])
    : value == null || value === ''
      ? []
      : [value]
  const selected = options.filter((option) =>
    values.includes(optionValue(option)),
  )
  const filtered = useMemo(() => {
    const words = normalize(allowSearch ? query.trim() : '').split(/\s+/)
    return options.filter((option) => {
      const text = normalize(
        `${optionLabel(option)} ${option.code ?? ''} ${option.short_name ?? ''} ${option.searchText ?? ''}`,
      )
      return words.every((word) => text.includes(word))
    })
  }, [options, query, allowSearch])
  const enabled = filtered.filter((option) => !option.disabled)
  const activeOption =
    enabled.find((option) => optionValue(option) === active) ?? enabled[0]
  const activeIndex = filtered.indexOf(activeOption)
  const message =
    error || (invalid && !selected.length ? 'Please select an option.' : '')
  const listId = `${id}-options`
  const activeId =
    open && activeOption ? `${id}-option-${activeIndex}` : undefined

  function close(restoreFocus = false) {
    setOpen(false)
    setQuery('')
    if (restoreFocus) trigger.current?.focus()
  }
  function show(last = false) {
    if (disabled) return
    setQuery('')
    const choices = options.filter((option) => !option.disabled)
    setActive(
      optionValue(
        selected.find((option) => !option.disabled) ??
          (last ? choices.at(-1) : choices[0]) ??
          {},
      ),
    )
    setOpen(true)
  }
  function choose(option) {
    if (!option || option.disabled) return
    const next = optionValue(option)
    setInvalid(false)
    onChange(
      multiple
        ? values.includes(next)
          ? values.filter((item) => item !== next)
          : [...values, next]
        : next,
    )
    if (!multiple) close(true)
  }

  useLayoutEffect(() => {
    if (!open || disabled) return
    function place() {
      const rect = trigger.current.getBoundingClientRect()
      const below = window.innerHeight - rect.bottom - 16
      const above = rect.top - 16
      const upwards = below < 260 && above > below
      const width = Math.min(
        Math.max(rect.width, menuMinWidth),
        window.innerWidth - 16,
      )
      const preferredLeft = menuAlign === 'end' ? rect.right - width : rect.left
      setPosition({
        left: Math.max(
          8,
          Math.min(preferredLeft, window.innerWidth - width - 8),
        ),
        width,
        maxHeight: Math.max(100, Math.min(360, upwards ? above : below)),
        ...(upwards
          ? { bottom: window.innerHeight - rect.top + 8 }
          : { top: rect.bottom + 8 }),
      })
    }
    place()
    search.current?.focus({ preventScroll: true })
    window.addEventListener('resize', place)
    window.addEventListener('scroll', place, true)
    return () => {
      window.removeEventListener('resize', place)
      window.removeEventListener('scroll', place, true)
    }
  }, [open, disabled, allowSearch, menuMinWidth, menuAlign])

  useDismissOnOutside(open, () => close(), [root, popup], { escape: false })
  useEffect(() => {
    if (open)
      document.getElementById(activeId)?.scrollIntoView?.({ block: 'nearest' })
  }, [open, activeId])

  function handleKey(event) {
    if (disabled) return
    const inSearch = event.target === search.current
    if (event.key === 'Tab') {
      if (open) close(popup.current?.contains(event.target))
      return
    }
    if (event.key === 'Escape' && open) {
      event.preventDefault()
      event.stopPropagation()
      close(true)
    } else if (['ArrowDown', 'ArrowUp'].includes(event.key)) {
      event.preventDefault()
      if (!open) show(event.key === 'ArrowUp')
      else {
        const index = enabled.indexOf(activeOption)
        setActive(
          optionValue(
            enabled[
              (index + (event.key === 'ArrowDown' ? 1 : -1) + enabled.length) %
                enabled.length
            ] ?? {},
          ),
        )
      }
    } else if (open && ['Home', 'End'].includes(event.key) && !inSearch) {
      event.preventDefault()
      setActive(
        optionValue((event.key === 'Home' ? enabled[0] : enabled.at(-1)) ?? {}),
      )
    } else if (
      (event.key === 'Enter' || (event.key === ' ' && !inSearch)) &&
      event.target === (inSearch ? search.current : trigger.current)
    ) {
      event.preventDefault()
      if (open) choose(activeOption)
      else show()
    } else if (
      event.target === trigger.current &&
      event.key.length === 1 &&
      !event.ctrlKey &&
      !event.metaKey &&
      !event.altKey
    ) {
      // Native-select style typeahead also works when allowSearch is false.
      event.preventDefault()
      const now = Date.now()
      const text =
        (now - typeahead.current.at < 700 ? typeahead.current.text : '') +
        event.key
      typeahead.current = { text, at: now }
      const match = options.find(
        (option) =>
          !option.disabled &&
          normalize(optionLabel(option)).startsWith(normalize(text)),
      )
      if (!open) show()
      if (match) setActive(optionValue(match))
    }
  }

  const controlStateClass = disabled
    ? 'border-slate-200/70 bg-slate-100/70 text-slate-400'
    : open
      ? 'border-brand bg-white ring-4 ring-brand/12'
      : message
        ? 'border-rose-300 bg-rose-50/30 hover:border-rose-400'
        : 'border-slate-200/90 bg-slate-50/60 hover:border-slate-300 hover:bg-white'

  return (
    <div
      ref={root}
      className="flex min-w-0 flex-col gap-1.5"
      onKeyDown={handleKey}
    >
      {label && (
        <label className={labelClass} htmlFor={id}>
          {label}
          {optional && <span className={optionalBadgeClass}>Optional</span>}
        </label>
      )}
      <div
        className={`relative flex items-center transition-all ${bare ? 'border-0 bg-transparent' : 'rounded-xl border shadow-2xs ' + controlStateClass}`}
      >
        <button
          id={id}
          ref={trigger}
          type="button"
          role="combobox"
          className={`flex w-full min-w-0 items-center justify-between gap-3 rounded-xl bg-transparent text-left leading-normal text-slate-700 focus:outline-none disabled:cursor-not-allowed ${compact ? 'min-h-7 px-2 py-1 text-[11px]' : 'min-h-11 px-3.5 py-2.5 text-sm'}`}
          aria-label={ariaLabel}
          aria-expanded={open && !disabled}
          aria-controls={open && !disabled ? listId : undefined}
          aria-haspopup="listbox"
          aria-required={required}
          aria-invalid={!!message}
          aria-activedescendant={!allowSearch ? activeId : undefined}
          aria-describedby={message || hint ? `${id}-hint` : undefined}
          disabled={disabled}
          onClick={() => (open ? close() : show())}
        >
          <span
            className={`min-w-0 flex-1 truncate ${
              selected.length ? 'font-medium text-slate-900' : 'text-slate-400'
            }`}
          >
            {multiple && selected.length
              ? `${selected.length} selected`
              : selected.length
                ? optionLabel(selected[0])
                : placeholder}
          </span>
          <span
            className={`text-slate-400 transition-transform duration-150 ${
              open && !disabled ? 'rotate-180 text-brand' : ''
            }`}
          >
            <Mark />
          </span>
        </button>
        {selected.length > 0 && !disabled && (multiple || !required) && (
          <button
            type="button"
            className="mr-2 inline-flex size-6 shrink-0 items-center justify-center rounded-full text-base leading-none text-slate-400 transition-colors hover:bg-slate-100 hover:text-slate-700"
            aria-label={`Clear ${label || ariaLabel}`}
            onClick={() => {
              onChange(multiple ? [] : null)
              trigger.current?.focus()
            }}
          >
            ×
          </button>
        )}
        <input
          className="pointer-events-none absolute inset-0 h-full w-full opacity-0"
          tabIndex={-1}
          aria-hidden="true"
          autoComplete="off"
          name={name}
          value={
            multiple
              ? selected.length
                ? JSON.stringify(values)
                : ''
              : (value ?? '')
          }
          readOnly={!required}
          onChange={() => {}}
          required={required}
          disabled={disabled}
          // Keep browser form validation and FormData support without a native select UI.
          onFocus={() => trigger.current?.focus()}
          onInvalid={(event) => {
            event.preventDefault()
            setInvalid(true)
            trigger.current?.focus()
          }}
        />
      </div>
      {multiple && selected.length > 0 && (
        <div
          className="flex flex-wrap gap-1.5 pt-0.5"
          aria-label={`Selected ${label}`}
        >
          {selected.map((option) => (
            <span
              key={optionValue(option)}
              className="inline-flex items-center gap-1.5 rounded-lg border border-indigo-200/80 bg-indigo-50/80 px-2.5 py-1 text-xs font-medium text-indigo-900"
            >
              {optionLabel(option)}
              <button
                type="button"
                className="inline-flex size-4 items-center justify-center rounded-full text-indigo-500 transition-colors hover:bg-indigo-200/60 hover:text-indigo-950"
                disabled={disabled}
                aria-label={`Remove ${optionLabel(option)}`}
                onClick={() => choose(option)}
              >
                ×
              </button>
            </span>
          ))}
        </div>
      )}
      {(message || hint) && (
        <span id={`${id}-hint`} className={message ? errorClass : hintClass}>
          {message || hint}
        </span>
      )}
      {open &&
        !disabled &&
        createPortal(
          <div
            ref={popup}
            className="fixed z-50 flex flex-col overflow-hidden rounded-2xl border border-slate-200/90 bg-white shadow-xl shadow-slate-900/10 ring-1 ring-slate-950/5"
            style={position}
            onKeyDown={(event) => {
              event.stopPropagation()
              handleKey(event)
            }}
          >
            {allowSearch && (
              <div className="flex items-center gap-2.5 border-b border-slate-100 bg-slate-50/80 px-3.5 py-2.5 text-slate-400">
                <svg
                  width="16"
                  height="16"
                  viewBox="0 0 20 20"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="1.6"
                  aria-hidden="true"
                >
                  <circle cx="8.5" cy="8.5" r="5.5" />
                  <path d="m13 13 4 4" />
                </svg>
                <input
                  ref={search}
                  type="search"
                  role="searchbox"
                  className="w-full min-w-0 bg-transparent text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none"
                  aria-label={`Search ${label || ariaLabel}`}
                  autoComplete="off"
                  aria-controls={listId}
                  aria-activedescendant={activeId}
                  placeholder={searchPlaceholder}
                  value={query}
                  onChange={(event) => {
                    setQuery(event.target.value)
                    setActive(null)
                  }}
                />
              </div>
            )}
            <div
              id={listId}
              role="listbox"
              aria-label={label || ariaLabel}
              aria-multiselectable={multiple || undefined}
              className="flex-1 overflow-y-auto p-1.5"
            >
              {filtered.map((option, index) => {
                const key = optionValue(option)
                const checked = values.includes(key)
                const isActive = activeOption === option
                const optionStateClass = option.disabled
                  ? 'cursor-not-allowed opacity-45'
                  : isActive && checked
                    ? 'bg-indigo-50 text-brand-deep'
                    : isActive
                      ? 'bg-slate-100/80 text-slate-900'
                      : checked
                        ? 'bg-indigo-50/60 font-medium text-brand-deep'
                        : 'text-slate-700 hover:bg-slate-100/70'

                return (
                  <div
                    key={key}
                    id={`${id}-option-${index}`}
                    role="option"
                    aria-selected={checked}
                    aria-disabled={!!option.disabled}
                    className={`flex cursor-pointer items-center gap-2.5 rounded-xl px-3 py-2 text-sm select-none transition-colors ${optionStateClass}`}
                    onMouseDown={(event) => event.preventDefault()}
                    onPointerMove={() => !option.disabled && setActive(key)}
                    onClick={() => choose(option)}
                  >
                    {multiple && (
                      <span
                        className={`inline-flex size-4 shrink-0 items-center justify-center rounded border transition-colors ${
                          checked
                            ? 'border-brand bg-brand text-white'
                            : 'border-slate-300 bg-white'
                        }`}
                      >
                        {checked && <Mark checked />}
                      </span>
                    )}
                    <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                      <span className="truncate">{optionLabel(option)}</span>
                      {option.description && (
                        <small className="text-xs text-slate-500">
                          {option.description}
                        </small>
                      )}
                    </span>
                    {!multiple && checked && (
                      <span className="text-brand">
                        <Mark checked />
                      </span>
                    )}
                  </div>
                )
              })}
            </div>
            {filtered.length === 0 && (
              <p
                className="px-4 py-6 text-center text-xs text-slate-500"
                role="status"
              >
                {options.length
                  ? 'No matches found. Try another search.'
                  : 'No options available.'}
              </p>
            )}
            {multiple && (
              <div className="flex items-center justify-between border-t border-slate-100 bg-slate-50/75 px-3.5 py-2 text-xs text-slate-500">
                <span aria-live="polite" className="font-medium">
                  {selected.length} selected
                </span>
                <button
                  type="button"
                  className="rounded-lg bg-brand-deep px-3 py-1.5 text-xs font-semibold text-white shadow-2xs transition-colors hover:bg-[#272372]"
                  onClick={() => close(true)}
                >
                  Done
                </button>
              </div>
            )}
          </div>,
          document.body,
        )}
    </div>
  )
}
