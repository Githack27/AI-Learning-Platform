import { useChallenges } from './useChallenges.js'
import { useState } from 'react'
import { api } from '../../../lib/api.js'

function PreviousChallenges() {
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
    <section className="space-y-3">
      <h2 className="text-lg font-semibold">Previous weeks</h2>
      {history &&
        (history.items.length ? (
          <ul className="divide-y divide-slate-200">
            {history.items.map((item) => (
              <li
                key={item.id}
                className="flex flex-wrap justify-between gap-2 py-2 text-sm"
              >
                <span>
                  {item.title} · {item.difficulty}
                </span>
                <span>
                  {item.solved ? 'Solved' : 'Attempted'}
                  {item.submissions ? ' · Best ' + item.bestScore + '/100' : ''}
                </span>
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-sm text-slate-600">
            Your past attempts will appear here when their week ends.
          </p>
        ))}
      {error && <p role="alert">{error}</p>}
      {(!history || history.next) && (
        <button
          className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
          onClick={load}
          disabled={loading}
        >
          {loading ? 'Loading…' : history ? 'Load more' : 'View past attempts'}
        </button>
      )}
    </section>
  )
}

export default function CodingProgress({ onOpen }) {
  const { data, error, refresh } = useChallenges(),
    metrics = data?.metrics
  return (
    <section className="mx-auto w-full max-w-4xl space-y-6 p-5 sm:p-8">
      <header className="rounded-2xl bg-slate-900 p-6 text-white">
        <h1 className="font-display text-3xl font-semibold">Coding progress</h1>
        <p className="mt-2 text-sm text-slate-300">
          Your weekly challenges and the programs you’ve solved.
        </p>
      </header>
      {error && (
        <p role="alert">
          {error}{' '}
          <button onClick={refresh} className="underline">
            Retry
          </button>
        </p>
      )}
      {!data && !error && <p role="status">Loading your progress…</p>}
      {data && (
        <>
          <dl className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            {[
              ['Attempted', metrics.attempted],
              ['Solved', metrics.solved],
              [
                'Time efficiency',
                metrics.timeEfficiency == null
                  ? '—'
                  : metrics.timeEfficiency + '%',
              ],
              [
                'Space efficiency',
                metrics.spaceEfficiency == null
                  ? '—'
                  : metrics.spaceEfficiency + '%',
              ],
            ].map(([label, value]) => (
              <div
                key={label}
                className="rounded-xl border border-slate-200 bg-white p-4"
              >
                <dt className="text-xs text-slate-600">{label}</dt>
                <dd className="mt-1 text-2xl font-semibold tabular-nums">
                  {value}
                </dd>
              </div>
            ))}
          </dl>
          <p className="text-xs text-slate-600">
            {metrics.submissions} graded submissions. Efficiency averages your
            best time and space marks across submitted problems.
          </p>
          <div>
            <h2 className="text-lg font-semibold">This week’s challenges</h2>
            {data.nextRelease && (
              <p className="text-sm text-slate-600">
                Next set due {new Date(data.nextRelease).toLocaleString()}.
              </p>
            )}
          </div>
          {!data.items.length && (
            <p role="status" className="rounded-xl bg-slate-50 p-4">
              Your weekly set is being prepared. It will appear here
              automatically.
            </p>
          )}
          <ul className="space-y-3">
            {data.items.map((item) => (
              <li key={item.id}>
                <button
                  onClick={() => onOpen(item.id)}
                  className="group flex w-full items-center justify-between gap-4 rounded-xl border border-slate-200 bg-white p-4 text-left hover:border-indigo-400"
                >
                  <div>
                    <span className="text-xs font-semibold text-indigo-700">
                      {item.difficulty}
                    </span>
                    <h3 className="mt-1 font-semibold">{item.title}</h3>
                    <span className="text-xs text-slate-600">
                      {item.solved ? 'Solved' : item.status || 'Unattempted'}
                      {item.bestScore != null && item.status
                        ? ' · Best ' + item.bestScore + '/100'
                        : ''}
                    </span>
                  </div>
                  <span className="text-sm text-indigo-700">
                    Open in editor →
                  </span>
                </button>
              </li>
            ))}
          </ul>
          <PreviousChallenges />
        </>
      )}
    </section>
  )
}
