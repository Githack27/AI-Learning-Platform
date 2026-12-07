import { useCallback, useRef, useState } from 'react'
import { useDismissOnOutside } from '../ui/useDismissOnOutside.js'

function PagesIcon({ name, size = 14 }) {
  const paths = {
    grid: (
      <>
        <rect x="4" y="4" width="6.5" height="6.5" rx="1.2" />
        <rect x="13.5" y="4" width="6.5" height="6.5" rx="1.2" />
        <rect x="4" y="13.5" width="6.5" height="6.5" rx="1.2" />
        <rect x="13.5" y="13.5" width="6.5" height="6.5" rx="1.2" />
      </>
    ),
    chevronDown: <path d="m7 10 5 5 5-5" />,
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
 * Dropdown navigation menu ("Pages") in the left section header intended to
 * switch components rendered inside the right-hand workspace section.
 */
export default function PagesDropdown({
  pages = [],
  activePageId = null,
  onSelectPage,
}) {
  const [open, setOpen] = useState(false)
  const rootRef = useRef(null)

  const close = useCallback(() => setOpen(false), [])
  useDismissOnOutside(open, close, [rootRef])

  return (
    <div ref={rootRef} className="relative">
      <button
        type="button"
        className={`inline-flex h-8.5 items-center gap-2 rounded-lg px-2.5 text-[14.5px] font-medium whitespace-nowrap transition-colors ${
          open
            ? 'bg-indigo-50/90 text-brand-deep'
            : 'text-slate-600 hover:bg-slate-100/80 hover:text-slate-900'
        }`}
        aria-expanded={open}
        aria-haspopup="menu"
        onClick={() => setOpen((prev) => !prev)}
      >
        <PagesIcon name="grid" size={17} />
        <span>Pages</span>
        <PagesIcon name="chevronDown" size={15} />
      </button>

      {open && (
        <div
          className="absolute top-[calc(100%+8px)] left-0 z-30 flex max-h-[calc(100dvh-7rem)] min-w-[216px] flex-col gap-0.5 overflow-y-auto rounded-xl border border-slate-200/90 bg-white p-1.5 shadow-xl shadow-slate-900/10 ring-1 ring-slate-950/5"
          role="menu"
          aria-label="Pages menu"
        >
          {pages.length === 0 ? (
            <p className="m-0 px-3 py-2.5 text-[13px] text-slate-500">
              No pages available yet.
            </p>
          ) : (
            pages.map((page) => {
              const active = page.id === activePageId
              return (
                <button
                  key={page.id}
                  type="button"
                  role="menuitemradio"
                  aria-checked={active}
                  className={`w-full rounded-lg px-3.5 py-2.5 text-left text-[14px] transition-colors ${
                    active
                      ? 'bg-indigo-50/90 font-semibold text-brand-deep'
                      : 'text-slate-700 hover:bg-slate-100/80 hover:text-slate-900'
                  }`}
                  onClick={() => {
                    setOpen(false)
                    onSelectPage?.(page.id)
                  }}
                >
                  {page.label}
                </button>
              )
            })
          )}
        </div>
      )}
    </div>
  )
}
