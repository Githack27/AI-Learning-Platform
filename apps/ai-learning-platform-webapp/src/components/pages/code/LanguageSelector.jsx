import { useCallback, useRef, useState } from 'react'
import { useDismissOnOutside } from '../../ui/useDismissOnOutside.js'
import { CODE_LANGUAGES } from './codeLanguages.js'

export function LanguageDropdown({
  languages = CODE_LANGUAGES,
  value = '',
  isDark,
  onChange,
}) {
  const [open, setOpen] = useState(false)
  const rootRef = useRef(null)

  const close = useCallback(() => setOpen(false), [])
  useDismissOnOutside(open, close, [rootRef])

  const selected = languages.find((item) => item.id === value) ?? null

  return (
    <div ref={rootRef} className="relative">
      <button
        type="button"
        aria-haspopup="menu"
        aria-expanded={open}
        aria-label="Choose programming language"
        onClick={() => setOpen((prev) => !prev)}
        className={`inline-flex h-8 items-center gap-1.5 rounded-lg border px-2.5 text-xs font-medium transition ${
          isDark
            ? open
              ? 'border-slate-500 bg-slate-800 text-white'
              : 'border-slate-800 bg-slate-900 text-slate-200 hover:border-slate-700'
            : open
              ? 'border-slate-400 bg-slate-100 text-slate-900'
              : 'border-slate-200 bg-white text-slate-700 hover:border-slate-300'
        }`}
      >
        <span>{selected ? selected.label : 'Language'}</span>
        {selected?.ext && (
          <span
            className={`font-mono text-[10px] ${
              isDark ? 'text-slate-400' : 'text-slate-500'
            }`}
          >
            {selected.ext}
          </span>
        )}
        <svg
          width="13"
          height="13"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.8"
          strokeLinecap="round"
          strokeLinejoin="round"
          className={`transition-transform duration-150 ${open ? 'rotate-180' : ''}`}
          aria-hidden="true"
        >
          <path d="m7 10 5 5 5-5" />
        </svg>
      </button>

      {open && (
        <div
          role="menu"
          aria-label="Programming languages"
          className={`absolute top-[calc(100%+8px)] right-0 z-30 grid max-h-72 w-56 grid-cols-1 gap-0.5 overflow-y-auto rounded-xl border p-1.5 shadow-xl ${
            isDark
              ? 'border-slate-800 bg-slate-900 shadow-black/50'
              : 'border-slate-200 bg-white shadow-slate-900/10'
          }`}
        >
          {languages.map((lang) => {
            const active = lang.id === value
            return (
              <button
                key={lang.id}
                type="button"
                role="menuitemradio"
                aria-checked={active}
                onClick={() => {
                  setOpen(false)
                  onChange?.(lang.id)
                }}
                className={`flex w-full items-center justify-between rounded-lg px-3 py-1.5 text-left text-xs transition ${
                  isDark
                    ? active
                      ? 'bg-slate-800 font-semibold text-white'
                      : 'text-slate-300 hover:bg-slate-800/70 hover:text-white'
                    : active
                      ? 'bg-slate-100 font-semibold text-slate-900'
                      : 'text-slate-700 hover:bg-slate-50 hover:text-slate-900'
                }`}
              >
                <span>{lang.label}</span>
                {lang.ext && (
                  <span
                    className={`font-mono text-[10.5px] ${
                      isDark ? 'text-slate-500' : 'text-slate-400'
                    }`}
                  >
                    {lang.ext}
                  </span>
                )}
              </button>
            )
          })}
        </div>
      )}
    </div>
  )
}

export function LanguageGate({ languages = CODE_LANGUAGES, isDark, onSelect }) {
  return (
    <div
      className={`flex flex-1 flex-col items-center justify-center p-6 sm:p-8 ${
        isDark ? 'bg-[#1e1e1e] text-slate-200' : 'bg-white text-slate-900'
      }`}
    >
      <div className="w-full max-w-lg text-center">
        <p
          className={`font-mono text-[11px] font-semibold tracking-wider uppercase ${
            isDark ? 'text-slate-400' : 'text-slate-500'
          }`}
        >
          Before you start
        </p>
        <h2 className="font-display mt-1 text-base font-semibold">
          Choose a programming language
        </h2>

        <div className="mt-4 grid grid-cols-2 gap-2 sm:grid-cols-4">
          {languages.map((lang) => (
            <button
              key={lang.id}
              type="button"
              onClick={() => onSelect?.(lang.id)}
              className={`flex items-center justify-between rounded-lg border px-3 py-2 text-left text-xs font-medium transition ${
                isDark
                  ? 'border-slate-700/80 bg-[#252526] text-slate-200 hover:border-slate-500 hover:bg-slate-800'
                  : 'border-slate-200 bg-slate-50/70 text-slate-800 hover:border-slate-400 hover:bg-slate-100'
              }`}
            >
              <span className="truncate">{lang.label}</span>
              {lang.ext && (
                <span
                  className={`font-mono text-[10px] ${
                    isDark ? 'text-slate-400' : 'text-slate-500'
                  }`}
                >
                  {lang.ext}
                </span>
              )}
            </button>
          ))}
        </div>
      </div>
    </div>
  )
}
