import { useState } from 'react'
import { api } from '../../../../lib/api.js'
import {
  difficultyStyle,
  formatMemory,
  formatRuntime,
  languageLabel,
} from './progressFormatters.js'

/**
 * Paginated archive of previous weekly challenges showing final status, score
 * breakdown, language, Big-O complexity, and execution telemetry.
 */
export default function PreviousChallengesSection() {
  const [history, setHistory] = useState(null)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')

  async function load() {
    setLoading(true)
    setError('')
    try {
      const page = await api(
        '/coding/history' + (history?.next ? '?before=' + history.next : ''),
      )
      setHistory({
        items: [...(history?.items || []), ...page.items],
        next: page.next,
      })
    } catch (e) {
      setError(e.message)
    } finally {
      setLoading(false)
    }
  }

  return (
    <section className="rounded-2xl border border-slate-200/85 bg-white p-4 shadow-[0_1px_4px_rgba(15,23,42,0.03)] sm:p-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="font-display text-sm font-semibold text-slate-900">
            Previous weeks archive
          </h2>
          <p className="text-xs text-slate-500">
            Completed and attempted challenges from past sprint windows.
          </p>
        </div>
        {(!history || history.next) && (
          <button
            type="button"
            className="rounded-xl border border-slate-200/90 bg-slate-50 px-3 py-1.5 text-xs font-medium text-slate-700 transition-colors hover:border-slate-300 hover:bg-slate-100 disabled:opacity-50"
            onClick={load}
            disabled={loading}
          >
            {loading
              ? 'Loading…'
              : history
                ? 'Load more'
                : 'View past attempts'}
          </button>
        )}
      </div>

      {error && (
        <p role="alert" className="mt-3 text-xs text-rose-700">
          {error}
        </p>
      )}

      {history &&
        (history.items.length ? (
          <ul className="mt-3 grid grid-cols-1 gap-2.5 @xl:grid-cols-2 @5xl:grid-cols-3">
            {history.items.map((item) => {
              const tone = difficultyStyle(item.difficulty)
              const t = item.lastTelemetry
              const ms = formatRuntime(t?.runtimeMs)
              const ram = formatMemory(t?.peakKiB)
              return (
                <li
                  key={item.id}
                  className="flex flex-col justify-between gap-1.5 rounded-xl border border-slate-200/75 bg-slate-50/45 px-3.5 py-2.5 text-xs"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <span className="font-semibold text-slate-900">
                        {item.title}
                      </span>
                      <div className="mt-0.5 flex flex-wrap items-center gap-1.5 text-[11px] text-slate-500">
                        <span
                          className={`rounded border px-1.5 py-0.2 font-medium ${tone.badge}`}
                        >
                          {item.difficulty}
                        </span>
                        {item.topic && <span>{item.topic}</span>}
                        {t?.language && (
                          <span>· {languageLabel(t.language)}</span>
                        )}
                      </div>
                    </div>
                    <span
                      className={`shrink-0 rounded-md px-2 py-0.5 text-[11px] font-semibold tabular-nums ${
                        item.solved
                          ? 'bg-emerald-50 text-emerald-700'
                          : 'bg-amber-50 text-amber-800'
                      }`}
                    >
                      {item.solved ? 'Solved' : 'Attempted'}
                      {item.submissions && item.bestScore != null
                        ? ` · ${item.bestScore}/100`
                        : ''}
                    </span>
                  </div>
                  {(t?.time || ms || ram || item.runs) && (
                    <div className="flex flex-wrap items-center gap-2 text-[10.5px] text-slate-500 tabular-nums">
                      {t?.time && (
                        <span>
                          {t.time} / {t.space || '—'}
                        </span>
                      )}
                      {ms && <span>· {ms}</span>}
                      {ram && <span>· {ram}</span>}
                      <span>
                        · {item.runs || 0} runs · {item.submissions || 0} submits
                      </span>
                    </div>
                  )}
                </li>
              )
            })}
          </ul>
        ) : (
          <p className="mt-3 text-xs text-slate-500">
            Your past attempts will appear here when their week ends.
          </p>
        ))}
    </section>
  )
}
