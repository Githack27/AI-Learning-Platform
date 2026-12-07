import { useCallback, useRef, useState } from 'react'
import { useDismissOnOutside } from '../../ui/useDismissOnOutside.js'

const difficultyColors = {
  Easy: ['bg-emerald-100 text-emerald-800', 'bg-emerald-950 text-emerald-200'],
  Medium: ['bg-amber-100 text-amber-900', 'bg-amber-950 text-amber-200'],
  Hard: ['bg-rose-100 text-rose-800', 'bg-rose-950 text-rose-200'],
  Professional: ['bg-violet-100 text-violet-800', 'bg-violet-950 text-violet-200'],
}

function DifficultyTag({ difficulty, isDark }) {
  if (!difficulty) return null

  const [light, dark] = difficultyColors[difficulty] ?? [
    'bg-slate-100 text-slate-700',
    'bg-slate-800 text-slate-200',
  ]

  return (
    <span
      className={`shrink-0 rounded-md px-1.5 py-0.5 text-[10px] leading-tight font-semibold ${
        isDark ? dark : light
      }`}
    >
      {difficulty}
    </span>
  )
}

function SumsChevron({ open }) {
  return (
    <svg
      width="14"
      height="14"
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
  )
}

export function CodeSumsDropdown({
  problems = [],
  selectedId = '',
  isDark = true,
  onSelectProblem,
}) {
  const [open, setOpen] = useState(false)
  const rootRef = useRef(null)

  const close = useCallback(() => setOpen(false), [])
  useDismissOnOutside(open, close, [rootRef])

  const selected = problems.find((item) => item.id === selectedId) ?? null

  return (
    <div
      ref={rootRef}
      className={problems.length ? 'relative @4xl:hidden' : 'relative'}
    >
      <button
        type="button"
        aria-expanded={open}
        aria-haspopup="menu"
        onClick={() => setOpen((prev) => !prev)}
        className={`inline-flex h-8 items-center gap-2 rounded-lg border px-2.5 text-xs font-medium transition ${
          isDark
            ? open
              ? 'border-slate-500 bg-slate-800 text-white'
              : 'border-slate-800 bg-slate-900 text-slate-300 hover:border-slate-700 hover:text-white'
            : open
              ? 'border-slate-400 bg-slate-100 text-slate-900'
              : 'border-slate-200 bg-white text-slate-700 hover:border-slate-300 hover:text-slate-900'
        }`}
      >
        <span className="max-w-[140px] truncate">
          {selected ? selected.title : 'Challenges'}
        </span>
        {problems.length > 0 && (
          <span
            className={`rounded px-1.5 py-0.5 font-mono text-[10px] tabular-nums ${
              isDark
                ? 'bg-slate-800 text-slate-300'
                : 'bg-slate-100 text-slate-600'
            }`}
          >
            {problems.length}
          </span>
        )}
        <SumsChevron open={open} />
      </button>

      {open && (
        <div
          role="menu"
          aria-label="Coding challenges menu"
          className={`absolute top-[calc(100%+8px)] left-0 z-30 flex max-h-[50dvh] min-w-[230px] max-w-[300px] flex-col gap-0.5 overflow-y-auto rounded-xl border p-1.5 shadow-xl ${
            isDark
              ? 'border-slate-800 bg-slate-900 shadow-black/50'
              : 'border-slate-200 bg-white shadow-slate-900/10'
          }`}
        >
          {problems.length === 0 ? (
            <p
              className={`m-0 px-3 py-2.5 text-xs ${
                isDark ? 'text-slate-400' : 'text-slate-500'
              }`}
            >
              Weekly challenges are being prepared
            </p>
          ) : (
            problems.map((problem, index) => {
              const active = problem.id === selectedId
              return (
                <button
                  key={problem.id}
                  type="button"
                  role="menuitemradio"
                  aria-checked={active}
                  onClick={() => {
                    setOpen(false)
                    onSelectProblem?.(active ? '' : problem.id)
                  }}
                  className={`flex w-full items-center justify-between gap-2 rounded-lg px-3 py-2 text-left text-xs transition ${
                    isDark
                      ? active
                        ? 'bg-slate-800 font-semibold text-white'
                        : 'text-slate-300 hover:bg-slate-800/70 hover:text-white'
                      : active
                        ? 'bg-slate-100 font-semibold text-slate-900'
                        : 'text-slate-700 hover:bg-slate-50 hover:text-slate-900'
                  }`}
                >
                  <span className="flex min-w-0 items-center gap-2">
                    <span className="shrink-0 font-mono text-[10.5px] text-slate-400">
                      {String(index + 1).padStart(2, '0')}
                    </span>
                    <span className="min-w-0">{problem.title}</span>
                    <DifficultyTag
                      difficulty={problem.difficulty}
                      isDark={isDark}
                    />
                  </span>
                  {problem.status && (
                    <span className="shrink-0 font-mono text-[10px] text-slate-400">
                      {problem.status}
                    </span>
                  )}
                </button>
              )
            })
          )}
        </div>
      )}
    </div>
  )
}

export function CodeSumsSidebar({
  problems = [],
  selectedId = '',
  isDark = true,
  onSelectProblem,
}) {
  if (problems.length === 0) return null

  return (
    <aside
      aria-label="Coding challenges list"
      className={`hidden w-[270px] shrink-0 flex-col border-r @4xl:flex ${
        isDark
          ? 'border-slate-800/90 bg-[#181818]'
          : 'border-slate-200 bg-slate-50'
      }`}
    >
      <div
        className={`flex items-center justify-between border-b px-4 py-3 ${
          isDark ? 'border-slate-800/80' : 'border-slate-200'
        }`}
      >
        <span
          className={`text-[11px] font-semibold tracking-wider uppercase ${
            isDark ? 'text-slate-400' : 'text-slate-500'
          }`}
        >
          Challenges
        </span>
        <span className="font-mono text-[11px] text-slate-400 tabular-nums">
          {problems.length}
        </span>
      </div>

      <div
        className={`flex-1 divide-y overflow-y-auto ${
          isDark ? 'divide-slate-800/60' : 'divide-slate-200/80'
        }`}
      >
        {problems.map((problem, index) => {
          const active = problem.id === selectedId
          return (
            <button
              key={problem.id}
              type="button"
              aria-pressed={active}
              onClick={() => onSelectProblem?.(active ? '' : problem.id)}
              className={`flex w-full flex-col gap-1 border-l-2 px-4 py-3 text-left transition ${
                isDark
                  ? active
                    ? 'border-l-white bg-[#252526] text-white'
                    : 'border-l-transparent text-slate-300 hover:bg-[#222223]'
                  : active
                    ? 'border-l-slate-900 bg-white text-slate-900'
                    : 'border-l-transparent text-slate-700 hover:bg-white/70'
              }`}
            >
              <div className="flex items-center justify-between gap-2 font-mono text-[10.5px] text-slate-400">
                <span>{String(index + 1).padStart(2, '0')}</span>
                {problem.status && <span>{problem.status}</span>}
              </div>
              <div className="flex items-start justify-between gap-2">
                <span className="text-xs leading-snug font-medium">
                  {problem.title}
                </span>
                <DifficultyTag
                  difficulty={problem.difficulty}
                  isDark={isDark}
                />
              </div>
            </button>
          )
        })}
      </div>
    </aside>
  )
}

export function SelectedProblemPanel({
  problem,
  language,
  isDark = true,
  onClearSelection,
}) {
  if (!problem) return null

  return (
    <section
      className={`border-b px-4 py-3 sm:px-5 ${
        isDark
          ? 'border-slate-800 bg-[#252526]'
          : 'border-slate-200 bg-slate-50/80'
      }`}
    >
      <div className="flex items-start justify-between gap-3">
        <h2
          className={`font-display text-sm font-semibold ${
            isDark ? 'text-white' : 'text-slate-900'
          }`}
        >
          {problem.title}
        </h2>
        <button
          type="button"
          onClick={onClearSelection}
          className={`shrink-0 rounded-md border px-2.5 py-1 text-[11px] font-medium transition ${
            isDark
              ? 'border-slate-700 text-slate-400 hover:border-slate-500 hover:text-white'
              : 'border-slate-200 bg-white text-slate-600 hover:border-slate-400 hover:text-slate-900'
          }`}
        >
          Close
        </button>
      </div>

      <div
        className={`mt-2 grid gap-2 text-xs ${
          isDark ? 'text-slate-300' : 'text-slate-600'
        }`}
      >
        {problem.prompt && (
          <p className="leading-relaxed whitespace-pre-wrap">{problem.prompt}</p>
        )}
        <p>
          {problem.inputFormat} {problem.outputFormat}
        </p>
        <p>
          <strong>Constraints</strong> · {problem.constraints}
        </p>
        {language === 'sql' && (
          <p>
            SQLite provides tokens(position, value) and input(line_number,
            line), both one-based. Return the required value from a SELECT.
          </p>
        )}
        {problem.samples.map((test, i) => (
          <div
            key={i}
            className="grid grid-cols-2 gap-2 rounded-lg bg-slate-400/10 p-2"
          >
            <div className="min-w-0">
              <p className="font-semibold">Sample input {i + 1}</p>
              <pre className="mt-1 overflow-x-auto">{test.input}</pre>
            </div>
            <div className="min-w-0">
              <p className="font-semibold">Expected output</p>
              <pre className="mt-1 overflow-x-auto">{test.output}</pre>
            </div>
          </div>
        ))}
      </div>
    </section>
  )
}
