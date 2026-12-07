import { useState } from 'react'
import {
  difficultyStyle,
  formatCountdown,
  formatMemory,
  formatRuntime,
  formatShortDateTime,
} from './progressFormatters.js'

const RING_RADIUS = 28
const RING_CIRCUMFERENCE = 2 * Math.PI * RING_RADIUS

function PillarBar({ label, sublabel, percent, toneClass }) {
  const numeric = percent == null ? null : Math.max(0, Math.min(100, percent))
  return (
    <div className="space-y-1.5">
      <div className="flex items-center justify-between gap-2 text-xs">
        <div className="flex items-baseline gap-1.5">
          <span className="font-medium text-slate-800">{label}</span>
          <span className="text-[11px] text-slate-400">{sublabel}</span>
        </div>
        <span className="font-semibold text-slate-900 tabular-nums">
          {numeric == null ? '—' : `${numeric}%`}
        </span>
      </div>
      <div
        className="h-2 overflow-hidden rounded-full bg-slate-100"
        role="progressbar"
        aria-label={label}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={numeric ?? undefined}
      >
        <div
          className={`h-full rounded-full transition-all duration-300 ${
            numeric == null ? 'w-0' : toneClass
          }`}
          style={{ width: numeric == null ? '0%' : `${numeric}%` }}
        />
      </div>
    </div>
  )
}

/**
 * Compact header cockpit summarizing weekly sprint completion, skill rubric
 * efficiency (correctness / time / space), and overall execution averages.
 */
export default function SkillOverviewHero({
  metrics,
  items = [],
  nextRelease,
  pending,
  refreshing = false,
  onRefresh,
}) {
  const weeklyTotal = metrics?.weeklyTotal ?? items.length
  const weeklySolved =
    metrics?.weeklySolved ?? items.filter((item) => item.solved).length
  const weeklyPct =
    weeklyTotal > 0 ? Math.round((weeklySolved / weeklyTotal) * 100) : 0
  const ringOffset = RING_CIRCUMFERENCE * (1 - weeklyPct / 100)

  const [renderedAt] = useState(() => Date.now())
  const avgRuntime = formatRuntime(metrics?.avgRuntimeMs)
  const avgMemory = formatMemory(metrics?.avgPeakKiB)
  const countdown = formatCountdown(nextRelease, renderedAt)

  return (
    <header className="rounded-2xl border border-slate-200/85 bg-white p-5 shadow-[0_1px_4px_rgba(15,23,42,0.03)]">
      <div className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-100 pb-4">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="font-display m-0 text-xl font-semibold tracking-tight text-slate-900 sm:text-2xl">
              Coding progress
            </h1>
            {countdown && (
              <span
                className="inline-flex items-center gap-1.5 rounded-full border border-indigo-200/80 bg-indigo-50/70 px-2.5 py-0.5 text-[11px] font-semibold text-brand-deep"
                title={`Next set due ${formatShortDateTime(nextRelease)}`}
              >
                <span
                  aria-hidden="true"
                  className="size-1.5 rounded-full bg-brand"
                />
                {countdown}
              </span>
            )}
            {pending && (
              <span
                role="status"
                className="inline-flex items-center gap-1.5 rounded-full border border-amber-200 bg-amber-50 px-2.5 py-0.5 text-[11px] font-medium text-amber-800"
              >
                Judging {pending.mode}…
              </span>
            )}
          </div>
          <p className="mt-1 text-xs text-slate-500 sm:text-[13px]">
            Algorithmic mastery, Big-O efficiency, and runtime performance
            across weekly sprints.
          </p>
        </div>

        <button
          type="button"
          onClick={onRefresh}
          disabled={refreshing}
          className="inline-flex h-8 shrink-0 items-center gap-1.5 rounded-lg border border-slate-200/90 bg-white px-3 text-xs font-medium text-slate-600 transition-colors hover:border-slate-300 hover:bg-slate-50 hover:text-slate-900 disabled:opacity-50"
        >
          <svg
            width="13"
            height="13"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.9"
            strokeLinecap="round"
            strokeLinejoin="round"
            aria-hidden="true"
            className={refreshing ? 'animate-spin' : ''}
          >
            <path d="M21 12a9 9 0 1 1-2.64-6.36" />
            <path d="M21 3v6h-6" />
          </svg>
          Refresh
        </button>
      </div>

      <div className="mt-4 grid grid-cols-1 gap-5 @2xl:grid-cols-[1.15fr_1fr]">
        <div className="flex flex-col justify-between gap-4 rounded-xl border border-slate-200/75 bg-slate-50/55 p-4">
          <div className="flex items-center gap-4">
            <div className="relative grid size-18 shrink-0 place-items-center">
              <svg
                width="72"
                height="72"
                viewBox="0 0 72 72"
                aria-hidden="true"
                className="-rotate-90"
              >
                <circle
                  cx="36"
                  cy="36"
                  r={RING_RADIUS}
                  fill="none"
                  stroke="#e2e8f0"
                  strokeWidth="6.5"
                />
                <circle
                  cx="36"
                  cy="36"
                  r={RING_RADIUS}
                  fill="none"
                  stroke="#059669"
                  strokeWidth="6.5"
                  strokeLinecap="round"
                  strokeDasharray={RING_CIRCUMFERENCE}
                  strokeDashoffset={ringOffset}
                />
              </svg>
              <span className="font-display absolute text-sm font-semibold text-slate-900 tabular-nums">
                {weeklyTotal > 0 ? `${weeklyPct}%` : '—'}
              </span>
            </div>

            <div className="min-w-0 flex-1">
              <p className="text-xs font-medium text-slate-500">
                Weekly sprint completion
              </p>
              <p className="mt-0.5 text-lg font-semibold text-slate-900 tabular-nums">
                {weeklySolved}
                <span className="text-sm font-normal text-slate-400">
                  {' '}
                  / {weeklyTotal} solved
                </span>
              </p>
              {items.length > 0 && (
                <div
                  className="mt-2 flex flex-wrap items-center gap-1"
                  aria-label="Weekly challenge status bar"
                >
                  {items.map((item) => {
                    const tone = difficultyStyle(item.difficulty)
                    return (
                      <span
                        key={item.id}
                        title={`${item.title} (${item.difficulty}) · ${
                          item.solved
                            ? 'Solved'
                            : item.status || 'Unattempted'
                        }`}
                        className={`h-2 flex-1 rounded-full transition-colors ${
                          item.solved
                            ? tone.bar
                            : item.status
                              ? 'bg-amber-300'
                              : 'bg-slate-200'
                        }`}
                      />
                    )
                  })}
                </div>
              )}
            </div>
          </div>

          <dl className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
            {[
              ['Solved total', metrics?.solved ?? 0],
              ['Attempted', metrics?.attempted ?? 0],
              [
                'Runs · Submits',
                `${metrics?.runs ?? 0} · ${metrics?.submissions ?? 0}`,
              ],
              ['First-try solves', metrics?.firstTrySolves ?? 0],
            ].map(([label, value]) => (
              <div
                key={label}
                className="rounded-lg border border-slate-200/80 bg-white px-2.5 py-2"
              >
                <dt className="text-[10.5px] font-medium text-slate-500">
                  {label}
                </dt>
                <dd className="mt-0.5 text-sm font-semibold text-slate-900 tabular-nums">
                  {value}
                </dd>
              </div>
            ))}
          </dl>
        </div>

        <div className="flex flex-col justify-between gap-3.5 rounded-xl border border-slate-200/75 bg-slate-50/55 p-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="font-display text-xs font-semibold tracking-tight text-slate-900 uppercase">
                Skill Rubric Evaluation
              </h2>
              <p className="text-[11px] text-slate-500">
                100 pts = 70 Correctness + 15 Time + 15 Space
              </p>
            </div>
            <span className="rounded-lg border border-slate-200/80 bg-white px-2.5 py-1 text-xs font-semibold text-slate-900 tabular-nums">
              {metrics?.avgBestScore == null
                ? 'Avg —'
                : `Avg ${metrics.avgBestScore}/100`}
            </span>
          </div>

          <div className="space-y-3">
            <PillarBar
              label="Correctness"
              sublabel="70 pts weight"
              percent={metrics?.correctnessEfficiency}
              toneClass="bg-indigo-600"
            />
            <PillarBar
              label="Time complexity"
              sublabel="15 pts weight"
              percent={metrics?.timeEfficiency}
              toneClass="bg-emerald-600"
            />
            <PillarBar
              label="Space complexity"
              sublabel="15 pts weight"
              percent={metrics?.spaceEfficiency}
              toneClass="bg-sky-600"
            />
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-200/70 pt-2.5 text-[11.5px] text-slate-500">
            <span>
              Avg execution:{' '}
              <strong className="font-semibold text-slate-800 tabular-nums">
                {avgRuntime || '—'}
              </strong>
            </span>
            <span>
              Avg peak RAM:{' '}
              <strong className="font-semibold text-slate-800 tabular-nums">
                {avgMemory || '—'}
              </strong>
            </span>
          </div>
        </div>
      </div>
    </header>
  )
}
