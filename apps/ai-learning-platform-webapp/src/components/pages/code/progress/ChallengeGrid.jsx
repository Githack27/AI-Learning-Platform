import { useState } from 'react'
import {
  difficultyStyle,
  formatMemory,
  formatRuntime,
  formatShortDateTime,
  languageLabel,
} from './progressFormatters.js'

const STATUS_TABS = [
  ['all', 'All'],
  ['solved', 'Solved'],
  ['attempted', 'Attempted'],
  ['todo', 'Todo'],
]

function ScoreBreakdownBar({ bestScore, correctness, timePts, spacePts }) {
  if (bestScore == null) return null
  const cWidth = Math.max(0, Math.min(70, correctness ?? 0))
  const tWidth = Math.max(0, Math.min(15, timePts ?? 0))
  const sWidth = Math.max(0, Math.min(15, spacePts ?? 0))
  return (
    <div className="mt-3 space-y-1">
      <div className="flex items-center justify-between text-[11px] tabular-nums">
        <span className="font-medium text-slate-600">
          Best {bestScore}/100
        </span>
        <span className="text-slate-400">
          {cWidth}/70 corr · {tWidth}/15 time · {sWidth}/15 space
        </span>
      </div>
      <div className="flex h-1.5 w-full overflow-hidden rounded-full bg-slate-100">
        {cWidth > 0 && (
          <div className="bg-indigo-600" style={{ width: `${cWidth}%` }} />
        )}
        {tWidth > 0 && (
          <div className="bg-emerald-500" style={{ width: `${tWidth}%` }} />
        )}
        {sWidth > 0 && (
          <div className="bg-sky-500" style={{ width: `${sWidth}%` }} />
        )}
      </div>
    </div>
  )
}

/**
 * Searchable, filterable two-column challenge workbench displaying score rubric
 * composition, language, achieved Big-O complexity, runtime, and peak memory.
 */
export default function ChallengeGrid({
  items = [],
  nextRelease,
  difficultyFilter,
  onChangeDifficulty,
  onOpen,
}) {
  const [statusFilter, setStatusFilter] = useState('all')
  const [query, setQuery] = useState('')

  const normalized = query.trim().toLowerCase()
  const counts = {
    all: items.length,
    solved: items.filter((item) => item.solved).length,
    attempted: items.filter((item) => !item.solved && item.status === 'Attempted')
      .length,
    todo: items.filter((item) => !item.solved && !item.status).length,
  }

  const visible = items.filter((item) => {
    if (
      difficultyFilter !== 'All' &&
      item.difficulty !== difficultyFilter
    )
      return false
    if (statusFilter === 'solved' && !item.solved) return false
    if (
      statusFilter === 'attempted' &&
      (item.solved || item.status !== 'Attempted')
    )
      return false
    if (statusFilter === 'todo' && (item.solved || item.status)) return false
    if (!normalized) return true
    return (
      item.title?.toLowerCase().includes(normalized) ||
      item.topic?.toLowerCase().includes(normalized) ||
      item.difficulty?.toLowerCase().includes(normalized)
    )
  })

  return (
    <section
      aria-label="Weekly challenges workbench"
      className="space-y-4 rounded-2xl border border-slate-200/85 bg-white p-4 shadow-[0_1px_4px_rgba(15,23,42,0.03)] sm:p-5"
    >
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="font-display text-base font-semibold text-slate-900">
            This week’s challenges
          </h2>
          {nextRelease && (
            <p className="text-xs text-slate-500">
              Next set due {formatShortDateTime(nextRelease)}
            </p>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div
            className="inline-flex rounded-xl border border-slate-200/90 bg-slate-50 p-0.5 text-xs"
            role="group"
            aria-label="Filter by completion status"
          >
            {STATUS_TABS.map(([id, label]) => (
              <button
                key={id}
                type="button"
                aria-pressed={statusFilter === id}
                onClick={() => setStatusFilter(id)}
                className={`rounded-lg px-2.5 py-1 font-medium transition-colors tabular-nums ${
                  statusFilter === id
                    ? 'bg-white text-slate-900 shadow-2xs'
                    : 'text-slate-500 hover:text-slate-800'
                }`}
              >
                {label} ({counts[id]})
              </button>
            ))}
          </div>

          <input
            type="search"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="Search challenge or pattern"
            aria-label="Search challenges"
            className="h-8.5 w-48 rounded-xl border border-slate-200/90 bg-white px-3 text-xs text-slate-800 placeholder:text-slate-400 focus:border-brand/60 focus:outline-none"
          />
        </div>
      </div>

      {!items.length ? (
        <p role="status" className="rounded-xl bg-slate-50 p-4 text-xs text-slate-600">
          Your weekly set is being prepared. It will appear here automatically.
        </p>
      ) : !visible.length ? (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-dashed border-slate-200 p-4 text-xs text-slate-500">
          <span>No challenges match the active filters.</span>
          <button
            type="button"
            onClick={() => {
              setStatusFilter('all')
              setQuery('')
              onChangeDifficulty('All')
            }}
            className="font-semibold text-brand hover:underline"
          >
            Reset filters
          </button>
        </div>
      ) : (
        <ul className="grid grid-cols-1 gap-3 @xl:grid-cols-2 @5xl:grid-cols-3">
          {visible.map((item) => {
            const tone = difficultyStyle(item.difficulty)
            const t = item.lastTelemetry
            const ms = formatRuntime(t?.runtimeMs)
            const ram = formatMemory(t?.peakKiB)
            const statusText = item.solved
              ? 'Solved'
              : item.status || 'Unattempted'

            return (
              <li key={item.id} className="flex">
                <button
                  type="button"
                  onClick={() => onOpen(item.id)}
                  className={`group flex w-full flex-col justify-between rounded-xl border p-4 text-left transition-all ${
                    item.solved
                      ? 'border-emerald-200/90 bg-emerald-50/20 hover:border-emerald-300'
                      : item.status
                        ? 'border-amber-200/90 bg-amber-50/15 hover:border-amber-300'
                        : 'border-slate-200/90 bg-white hover:border-brand/50 hover:shadow-xs'
                  }`}
                >
                  <div>
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span
                          className={`rounded-md border px-2 py-0.5 text-[11px] font-semibold ${tone.badge}`}
                        >
                          {item.difficulty}
                        </span>
                        {item.topic && (
                          <span className="rounded-md bg-slate-100 px-2 py-0.5 text-[11px] font-medium text-slate-600">
                            {item.topic}
                          </span>
                        )}
                      </div>
                      <span
                        className={`rounded-full px-2 py-0.5 text-[11px] font-semibold ${
                          item.solved
                            ? 'bg-emerald-100/90 text-emerald-800'
                            : item.status
                              ? 'bg-amber-100/90 text-amber-800'
                              : 'bg-slate-100 text-slate-500'
                        }`}
                      >
                        {statusText}
                      </span>
                    </div>

                    <h3 className="font-display mt-2.5 text-[15px] font-semibold text-slate-900 group-hover:text-brand-deep">
                      {item.title}
                    </h3>

                    <ScoreBreakdownBar
                      bestScore={item.bestScore}
                      correctness={item.bestCorrectnessPoints}
                      timePts={item.bestTimePoints}
                      spacePts={item.bestSpacePoints}
                    />
                  </div>

                  <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-slate-200/70 pt-2.5 text-[11px] text-slate-500 tabular-nums">
                    <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1">
                      {t?.language && (
                        <span className="font-semibold text-slate-700">
                          {languageLabel(t.language)}
                        </span>
                      )}
                      {t?.time && (
                        <span>
                          {t.time} · {t.space || '—'}
                        </span>
                      )}
                      {ms && <span>{ms}</span>}
                      {ram && <span>{ram}</span>}
                      {!t && (
                        <span>
                          {item.targetTime
                            ? `Target ${item.targetTime} · ${item.targetSpace}`
                            : `${item.runs || 0} runs`}
                        </span>
                      )}
                    </div>

                    <span className="font-semibold text-brand transition-transform group-hover:translate-x-0.5">
                      {item.solved
                        ? 'Review →'
                        : item.status
                          ? 'Continue →'
                          : 'Solve →'}
                    </span>
                  </div>
                </button>
              </li>
            )
          })}
        </ul>
      )}
    </section>
  )
}
