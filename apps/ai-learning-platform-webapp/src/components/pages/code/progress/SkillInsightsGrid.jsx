import { useState } from 'react'
import {
  difficultyStyle,
  formatMemory,
  formatRuntime,
  formatShortDateTime,
  languageLabel,
} from './progressFormatters.js'

/**
 * Three-panel skill analytics row covering difficulty mastery, algorithmic
 * patterns & programming languages, and the recent judge execution timeline.
 */
export default function SkillInsightsGrid({
  breakdowns,
  recentAttempts = [],
  activeDifficulty,
  onToggleDifficulty,
  onOpenChallenge,
}) {
  const [insightTab, setInsightTab] = useState('patterns')
  const difficulties = breakdowns?.byDifficulty || []
  const topics = breakdowns?.byTopic || []
  const languages = breakdowns?.byLanguage || []

  return (
    <section
      aria-label="Coding skill analytics"
      className="grid grid-cols-1 gap-4 @xl:grid-cols-2 @4xl:grid-cols-3"
    >
      <article className="flex flex-col rounded-2xl border border-slate-200/85 bg-white p-4 shadow-[0_1px_4px_rgba(15,23,42,0.03)]">
        <div className="flex items-center justify-between gap-2">
          <h2 className="font-display text-sm font-semibold text-slate-900">
            Difficulty Mastery
          </h2>
          {activeDifficulty !== 'All' && (
            <button
              type="button"
              onClick={() => onToggleDifficulty('All')}
              className="text-[11px] font-medium text-brand hover:underline"
            >
              Clear filter
            </button>
          )}
        </div>
        <p className="mt-0.5 text-[11.5px] text-slate-500">
          Click any tier to filter this week’s challenges.
        </p>

        <div className="mt-3 flex flex-1 flex-col justify-between gap-2">
          {difficulties.map((tier) => {
            const tone = difficultyStyle(tier.difficulty)
            const selected = activeDifficulty === tier.difficulty
            const pct =
              tier.weeklyTotal > 0
                ? Math.round((tier.weeklySolved / tier.weeklyTotal) * 100)
                : 0
            return (
              <button
                key={tier.difficulty}
                type="button"
                aria-pressed={selected}
                onClick={() =>
                  onToggleDifficulty(selected ? 'All' : tier.difficulty)
                }
                className={`rounded-xl border p-2.5 text-left transition-all ${
                  selected
                    ? 'border-brand/70 bg-indigo-50/45 ring-2 ring-brand/15'
                    : 'border-slate-200/75 bg-slate-50/50 hover:border-slate-300 hover:bg-slate-50'
                }`}
              >
                <div className="flex items-center justify-between gap-2 text-xs">
                  <span className="inline-flex items-center gap-1.5 font-semibold text-slate-800">
                    <span className={`size-2 rounded-full ${tone.dot}`} />
                    {tier.difficulty}
                  </span>
                  <div className="flex items-center gap-2 text-[11px] text-slate-500 tabular-nums">
                    {tier.avgScore != null && (
                      <span className="rounded bg-white px-1.5 py-0.5 font-medium text-slate-700 ring-1 ring-slate-200/80">
                        {tier.avgScore}/100
                      </span>
                    )}
                    <span>
                      {tier.weeklySolved}/{tier.weeklyTotal} wk
                    </span>
                  </div>
                </div>
                <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-slate-200/80">
                  <div
                    className={`h-full rounded-full transition-all ${tone.bar}`}
                    style={{ width: `${pct}%` }}
                  />
                </div>
              </button>
            )
          })}
        </div>
      </article>

      <article className="flex flex-col rounded-2xl border border-slate-200/85 bg-white p-4 shadow-[0_1px_4px_rgba(15,23,42,0.03)]">
        <div className="flex items-center justify-between gap-2">
          <h2 className="font-display text-sm font-semibold text-slate-900">
            Patterns &amp; Languages
          </h2>
          <div
            role="tablist"
            aria-label="Skill telemetry view"
            className="inline-flex rounded-lg border border-slate-200/90 bg-slate-50 p-0.5 text-[11px]"
          >
            {[
              ['patterns', 'Patterns'],
              ['languages', 'Languages'],
            ].map(([id, label]) => (
              <button
                key={id}
                type="button"
                role="tab"
                aria-selected={insightTab === id}
                onClick={() => setInsightTab(id)}
                className={`rounded-md px-2 py-0.5 font-medium transition-colors ${
                  insightTab === id
                    ? 'bg-white text-slate-900 shadow-2xs'
                    : 'text-slate-500 hover:text-slate-800'
                }`}
              >
                {label}
              </button>
            ))}
          </div>
        </div>

        <div className="mt-3 max-h-60 flex-1 space-y-2 overflow-y-auto pr-0.5">
          {insightTab === 'patterns' ? (
            topics.length ? (
              topics.map((topic) => (
                <div
                  key={topic.family}
                  className="flex items-center justify-between gap-2 rounded-xl border border-slate-200/75 bg-slate-50/45 px-3 py-2 text-xs"
                >
                  <div className="min-w-0">
                    <p className="truncate font-medium text-slate-800">
                      {topic.label}
                    </p>
                    <p className="text-[11px] text-slate-500">
                      Target {topic.targetTime || '—'} ·{' '}
                      {topic.targetSpace || '—'}
                    </p>
                  </div>
                  <div className="shrink-0 text-right tabular-nums">
                    <span
                      className={`inline-block rounded-md px-2 py-0.5 text-[11px] font-semibold ${
                        topic.solved > 0
                          ? 'bg-emerald-50 text-emerald-700'
                          : topic.attempted > 0
                            ? 'bg-amber-50 text-amber-800'
                            : 'bg-slate-100 text-slate-500'
                      }`}
                    >
                      {topic.solved}/{topic.total} solved
                    </span>
                    {topic.bestScore != null && (
                      <p className="mt-0.5 text-[10.5px] text-slate-500">
                        Best {topic.bestScore}/100
                      </p>
                    )}
                  </div>
                </div>
              ))
            ) : (
              <p className="rounded-xl border border-dashed border-slate-200 p-4 text-center text-xs text-slate-500">
                Pattern telemetry populates once your weekly set arrives.
              </p>
            )
          ) : languages.length ? (
            languages.map((lang) => {
              const ms = formatRuntime(lang.avgRuntimeMs)
              const ram = formatMemory(lang.avgPeakKiB)
              return (
                <div
                  key={lang.language}
                  className="rounded-xl border border-slate-200/75 bg-slate-50/45 px-3 py-2.5 text-xs"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-semibold text-slate-900">
                      {languageLabel(lang.language)}
                    </span>
                    <span className="rounded-md bg-emerald-50 px-2 py-0.5 text-[11px] font-semibold text-emerald-700 tabular-nums">
                      {lang.solvedChallenges} solved
                    </span>
                  </div>
                  <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-0.5 text-[11px] text-slate-500 tabular-nums">
                    <span>
                      {lang.runs} runs · {lang.submissions} submits
                    </span>
                    {ms && <span>avg {ms}</span>}
                    {ram && <span>{ram}</span>}
                  </div>
                </div>
              )
            })
          ) : (
            <p className="rounded-xl border border-dashed border-slate-200 p-4 text-center text-xs text-slate-500">
              No completed runs or submissions yet. Run code in the editor to
              track language metrics.
            </p>
          )}
        </div>
      </article>

      <article className="flex flex-col rounded-2xl border border-slate-200/85 bg-white p-4 shadow-[0_1px_4px_rgba(15,23,42,0.03)] @xl:col-span-2 @4xl:col-span-1">
        <div className="flex items-center justify-between gap-2">
          <h2 className="font-display text-sm font-semibold text-slate-900">
            Execution Stream
          </h2>
          <span className="text-[11px] text-slate-500 tabular-nums">
            Last {recentAttempts.length} judged
          </span>
        </div>

        <div className="mt-3 max-h-60 flex-1 space-y-2 overflow-y-auto pr-0.5">
          {recentAttempts.length ? (
            recentAttempts.map((attempt) => {
              const tone = difficultyStyle(attempt.difficulty)
              const ms = formatRuntime(attempt.runtimeMs)
              const ram = formatMemory(attempt.peakKiB)
              return (
                <div
                  key={attempt.id}
                  className="rounded-xl border border-slate-200/75 bg-slate-50/45 px-3 py-2 text-xs"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      {attempt.isCurrentWeek ? (
                        <button
                          type="button"
                          onClick={() => onOpenChallenge(attempt.challengeId)}
                          className="truncate text-left font-medium text-slate-900 hover:text-brand hover:underline"
                        >
                          {attempt.title}
                        </button>
                      ) : (
                        <p className="truncate font-medium text-slate-800">
                          {attempt.title}
                        </p>
                      )}
                      <div className="mt-0.5 flex flex-wrap items-center gap-1.5 text-[10.5px] text-slate-500">
                        <span
                          className={`rounded border px-1.5 py-0.2 font-medium ${tone.badge}`}
                        >
                          {attempt.difficulty}
                        </span>
                        <span>{languageLabel(attempt.language)}</span>
                        <span>·</span>
                        <span className="capitalize">{attempt.mode}</span>
                        {attempt.createdAt && (
                          <>
                            <span>·</span>
                            <span>{formatShortDateTime(attempt.createdAt)}</span>
                          </>
                        )}
                      </div>
                    </div>

                    <span
                      className={`shrink-0 rounded-md px-2 py-0.5 text-[11px] font-semibold tabular-nums ${
                        attempt.state === 'error'
                          ? 'bg-rose-50 text-rose-700'
                          : attempt.mode === 'submit'
                            ? attempt.solved
                              ? 'bg-emerald-50 text-emerald-700'
                              : 'bg-amber-50 text-amber-800'
                            : 'bg-slate-100 text-slate-700'
                      }`}
                    >
                      {attempt.state === 'error'
                        ? 'Error'
                        : attempt.mode === 'submit'
                          ? `${attempt.score ?? 0}/100`
                          : `${attempt.passed ?? 0}/${attempt.total ?? 0}`}
                    </span>
                  </div>

                  {(attempt.time || ms || ram) && (
                    <div className="mt-1.5 flex flex-wrap items-center gap-2 text-[10.5px] text-slate-500 tabular-nums">
                      {attempt.time && (
                        <span>
                          Time {attempt.time} · Space {attempt.space || '—'}
                        </span>
                      )}
                      {ms && <span>· {ms}</span>}
                      {ram && <span>· {ram}</span>}
                    </div>
                  )}
                </div>
              )
            })
          ) : (
            <p className="rounded-xl border border-dashed border-slate-200 p-4 text-center text-xs text-slate-500">
              No judged executions recorded yet. Run samples or submit a
              solution to view latency and Big-O diagnostics.
            </p>
          )}
        </div>
      </article>
    </section>
  )
}
