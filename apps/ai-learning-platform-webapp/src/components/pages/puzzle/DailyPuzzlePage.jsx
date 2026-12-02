import { useEffect, useRef, useState } from 'react'
import { api } from '../../../lib/api.js'

const dateLabel = (day) =>
  new Intl.DateTimeFormat('en-IN', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  }).format(new Date(day + 'T12:00:00+05:30'))
const actionButton =
  'inline-flex items-center justify-center rounded-xl bg-brand px-5 py-3 text-sm font-semibold text-white transition hover:brightness-110 disabled:cursor-not-allowed disabled:opacity-50'
const secondaryButton =
  'rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-xs font-semibold text-slate-600 transition hover:border-indigo-200 hover:text-brand disabled:cursor-not-allowed disabled:opacity-40'

function PuzzleIcon() {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.6"
      strokeLinecap="round"
      strokeLinejoin="round"
      className="size-7"
      aria-hidden="true"
    >
      <path d="M10 4a2 2 0 1 1 4 0v1h3.5A1.5 1.5 0 0 1 19 6.5V10h1a2 2 0 1 1 0 4h-1v3.5a1.5 1.5 0 0 1-1.5 1.5H14v-1a2 2 0 1 0-4 0v1H6.5A1.5 1.5 0 0 1 5 17.5V14H4a2 2 0 1 1 0-4h1V6.5A1.5 1.5 0 0 1 6.5 5H10V4Z" />
    </svg>
  )
}

export default function DailyPuzzlePage() {
  const [data, setData] = useState(null),
    [loading, setLoading] = useState(true)
  const [answer, setAnswer] = useState(''),
    [working, setWorking] = useState(false)
  const [error, setError] = useState(''),
    [reveal, setReveal] = useState(false)
  const [reload, setReload] = useState(0),
    [clock, setClock] = useState(() => Date.now())
  const requestRef = useRef(null),
    inFlight = useRef(false),
    retry = useRef(null),
    mounted = useRef(false)
  const resetsAt = data?.resetsAt
  useEffect(() => {
    mounted.current = true
    return () => {
      mounted.current = false
      requestRef.current?.abort()
    }
  }, [])
  useEffect(() => {
    const controller = new AbortController()
    api('/puzzles/daily', {
      signal: AbortSignal.any([controller.signal, AbortSignal.timeout(20000)]),
    })
      .then((result) => {
        if (controller.signal.aborted) return
        setData((previous) => (previous?.day > result.day ? previous : result))
        setAnswer(result.progress.submittedAnswer || '')
        setReveal(false)
        setError('')
        setClock(Date.now())
      })
      .catch((failure) => {
        if (!controller.signal.aborted) setError(failure.message)
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false)
      })
    return () => controller.abort()
  }, [reload])
  useEffect(() => {
    const timer = setInterval(() => setClock(Date.now()), 30000)
    const visible = () => {
      if (document.visibilityState === 'visible' && !inFlight.current)
        setReload((value) => value + 1)
    }
    document.addEventListener('visibilitychange', visible)
    return () => {
      clearInterval(timer)
      document.removeEventListener('visibilitychange', visible)
    }
  }, [])
  useEffect(() => {
    if (!resetsAt) return
    const timer = setTimeout(
      () => {
        setLoading(true)
        setReload((value) => value + 1)
      },
      Math.max(0, new Date(resetsAt).getTime() - Date.now()) + 100,
    )
    return () => clearTimeout(timer)
  }, [resetsAt])

  const act = async (kind) => {
    if (inFlight.current || !data) return
    if (kind === 'answer' && !answer.trim()) return
    inFlight.current = true
    setWorking(true)
    setError('')
    const signature = JSON.stringify([
      kind,
      data.day,
      kind === 'answer' ? answer.trim() : null,
    ])
    const requestId =
      retry.current?.signature === signature
        ? retry.current.requestId
        : crypto.randomUUID()
    const controller = new AbortController()
    requestRef.current = controller
    try {
      const result = await api('/puzzles/daily/' + kind, {
        method: 'POST',
        signal: AbortSignal.any([
          controller.signal,
          AbortSignal.timeout(20000),
        ]),
        body: {
          day: data.day,
          requestId,
          ...(kind === 'answer' ? { answer: answer.trim() } : {}),
        },
      })
      if (!mounted.current) return
      setData((previous) => (previous?.day > result.day ? previous : result))
      setReveal(false)
      retry.current = null
      window.dispatchEvent(new Event('daily-puzzle-updated'))
    } catch (failure) {
      if (!mounted.current) return
      retry.current = { signature, requestId }
      setError(
        failure.name === 'TimeoutError'
          ? 'The request timed out. Try again; your saved attempt will not be counted twice.'
          : failure.message,
      )
      if (failure.fields?.dayExpired) {
        setLoading(true)
        setReload((value) => value + 1)
      }
    } finally {
      inFlight.current = false
      requestRef.current = null
      if (mounted.current) setWorking(false)
    }
  }
  const refresh = () => {
    setError('')
    setLoading(true)
    setReload((value) => value + 1)
  }
  if (!data)
    return (
      <div className="p-6 sm:p-8">
        {loading ? (
          <p role="status" className="text-sm text-slate-500">
            Getting today’s challenge ready…
          </p>
        ) : (
          <div
            role="alert"
            className="rounded-2xl border border-rose-100 bg-rose-50 p-5 text-sm text-rose-800"
          >
            <p>{error || 'Unable to load today’s puzzle.'}</p>
            <button
              type="button"
              onClick={refresh}
              className={secondaryButton + ' mt-4'}
            >
              Try again
            </button>
          </div>
        )}
      </div>
    )

  const { puzzle, progress, stats } = data,
    finished = progress.status !== 'IN_PROGRESS'
  const minutes = Math.max(
    0,
    Math.ceil((new Date(data.resetsAt).getTime() - clock) / 60000),
  )
  const countdown = `${Math.floor(minutes / 60)}h ${minutes % 60}m`
  const repeated =
    progress.attempts > 0 && answer.trim() === progress.submittedAnswer
  return (
    <div className="mx-auto w-full max-w-3xl space-y-5 p-5 sm:p-8">
      <header className="relative overflow-hidden rounded-3xl border border-orange-100 bg-gradient-to-br from-orange-50 via-amber-50/60 to-white p-6">
        <div className="mb-5 flex items-start justify-between gap-4">
          <span className="grid size-14 shrink-0 place-items-center rounded-2xl bg-orange-500 text-white shadow-lg shadow-orange-200/50">
            <PuzzleIcon />
          </span>
          <time
            dateTime={data.day}
            className="rounded-full border border-orange-100 bg-white/90 px-3 py-1.5 text-[11px] font-semibold text-orange-800"
          >
            {dateLabel(data.day)}
          </time>
        </div>
        <p className="text-[10px] font-bold tracking-[.18em] text-orange-700 uppercase">
          A little curiosity, every day
        </p>
        <h1 className="font-display mt-2 text-3xl font-semibold tracking-tight text-slate-900">
          Daily Puzzle
        </h1>
        <p className="mt-2 max-w-md text-sm leading-6 text-slate-600">
          One fresh challenge. Think it through, take a hint, and discover
          something new.
        </p>
        <p className="mt-4 text-[11px] text-slate-500">
          Next challenge in{' '}
          <span className="font-semibold text-slate-700">{countdown}</span> ·
          Resets at midnight, India time
        </p>
      </header>

      <section
        aria-label="Your puzzle progress"
        className="grid grid-cols-2 gap-3 sm:grid-cols-4"
      >
        {[
          [
            'Current streak',
            `${stats.currentStreak} ${stats.currentStreak === 1 ? 'day' : 'days'}`,
          ],
          [
            'Best streak',
            `${stats.bestStreak} ${stats.bestStreak === 1 ? 'day' : 'days'}`,
          ],
          ['Puzzles solved', stats.solved],
          ['Today’s score', finished ? `${progress.score}/100` : '—'],
        ].map(([label, value]) => (
          <div
            key={label}
            className="rounded-2xl border border-slate-200 bg-white p-4"
          >
            <p className="text-[10px] font-medium text-slate-500">{label}</p>
            <p className="font-display mt-1 text-xl font-semibold text-slate-800">
              {value}
            </p>
          </div>
        ))}
      </section>
      {error && (
        <div
          role="alert"
          className="rounded-xl border border-rose-100 bg-rose-50 p-3 text-xs text-rose-700"
        >
          {error}
        </div>
      )}
      <section
        aria-labelledby="puzzle-title"
        aria-busy={working || loading}
        className="rounded-3xl border border-slate-200 bg-white p-5 shadow-2xs sm:p-6"
      >
        <div className="mb-4 flex flex-wrap items-center gap-2 text-[10px] font-semibold">
          <span className="rounded-full bg-indigo-50 px-3 py-1 text-indigo-700">
            {puzzle.category}
          </span>
          <span className="rounded-full bg-slate-100 px-3 py-1 text-slate-600">
            {puzzle.difficulty}
          </span>
          <span className="ml-auto text-slate-400">
            {finished
              ? 'Challenge finished'
              : `${progress.attemptsRemaining} ${progress.attemptsRemaining === 1 ? 'attempt' : 'attempts'} left`}
          </span>
        </div>
        <h2
          id="puzzle-title"
          className="font-display text-xl font-semibold tracking-tight text-slate-900"
        >
          {puzzle.title}
        </h2>
        <p className="mt-3 text-sm leading-7 whitespace-pre-wrap text-slate-700">
          {puzzle.question}
        </p>
        <form
          onSubmit={(event) => {
            event.preventDefault()
            act('answer')
          }}
          className="mt-6 space-y-4"
        >
          {puzzle.kind === 'choice' ? (
            <fieldset
              disabled={working || finished || loading}
              className="space-y-2.5"
            >
              <legend className="sr-only">Choose your answer</legend>
              {puzzle.options.map((option, index) => {
                const selected = answer === option.value,
                  correct = finished && option.label === progress.result?.answer
                return (
                  <label
                    key={option.value}
                    className={`flex items-center gap-3 rounded-xl border p-3.5 text-sm transition ${finished ? 'cursor-default' : 'cursor-pointer'} ${correct ? 'border-emerald-300 bg-emerald-50 text-emerald-900' : selected ? 'border-indigo-400 bg-indigo-50/60 text-indigo-950' : 'border-slate-200 text-slate-700 hover:border-slate-300'} has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-brand`}
                  >
                    <input
                      className="sr-only"
                      type="radio"
                      name="puzzle-answer"
                      value={option.value}
                      checked={selected}
                      onChange={() => setAnswer(option.value)}
                    />
                    <span
                      aria-hidden="true"
                      className={`grid size-7 shrink-0 place-items-center rounded-lg text-xs font-bold ${correct ? 'bg-emerald-600 text-white' : selected ? 'bg-brand text-white' : 'bg-slate-100 text-slate-500'}`}
                    >
                      {correct ? '✓' : String.fromCharCode(65 + index)}
                    </span>
                    <span>{option.label}</span>
                    {correct && (
                      <span className="ml-auto text-[10px] font-semibold">
                        Correct answer
                      </span>
                    )}
                  </label>
                )
              })}
            </fieldset>
          ) : (
            <div>
              <label
                htmlFor="puzzle-answer"
                className="mb-2 block text-xs font-semibold text-slate-700"
              >
                Your answer
              </label>
              <input
                id="puzzle-answer"
                value={answer}
                onChange={(event) => setAnswer(event.target.value)}
                disabled={working || finished || loading}
                maxLength={120}
                autoComplete="off"
                placeholder="Type your answer…"
                className="w-full rounded-xl border border-slate-200 bg-white px-4 py-3 text-sm outline-none focus:border-indigo-400 focus:ring-2 focus:ring-indigo-100 disabled:bg-slate-50"
              />
            </div>
          )}
          {!finished && (
            <>
              {progress.attempts > 0 && (
                <p role="status" className="text-xs leading-5 text-amber-700">
                  Not quite yet. Take another look — you have{' '}
                  {progress.attemptsRemaining}{' '}
                  {progress.attemptsRemaining === 1 ? 'attempt' : 'attempts'}{' '}
                  left.
                </p>
              )}
              <div className="flex flex-wrap items-center gap-3">
                <button
                  type="submit"
                  disabled={!answer.trim() || repeated || working || loading}
                  className={actionButton}
                >
                  {working ? 'Saving…' : 'Check answer'}
                </button>
                <button
                  type="button"
                  onClick={() => act('hint')}
                  disabled={
                    working ||
                    loading ||
                    progress.hintsUsed >= progress.totalHints
                  }
                  className={secondaryButton}
                >
                  {progress.hintsUsed >= progress.totalHints
                    ? 'All hints shown'
                    : `Get a hint (${progress.totalHints - progress.hintsUsed} left)`}
                </button>
              </div>
              <p className="text-[10px] leading-5 text-slate-400">
                Start with 100 points. Each incorrect attempt costs 20 points;
                each hint costs 10. Only solving the puzzle adds to your streak.
              </p>
            </>
          )}
        </form>
        {progress.hints.length > 0 && (
          <aside
            aria-label="Puzzle hints"
            className="mt-5 rounded-xl border border-amber-100 bg-amber-50/70 p-4"
          >
            <h3 className="mb-2 text-xs font-semibold text-amber-900">
              A nudge in the right direction
            </h3>
            <ol className="list-inside list-decimal space-y-2 text-xs leading-6 text-amber-900/80">
              {progress.hints.map((hint, index) => (
                <li key={index}>{hint}</li>
              ))}
            </ol>
          </aside>
        )}
        {finished && (
          <div
            role="status"
            className={`mt-5 rounded-2xl border p-5 ${progress.status === 'SOLVED' ? 'border-emerald-200 bg-emerald-50' : 'border-indigo-100 bg-indigo-50/60'}`}
          >
            <p
              className={`text-sm font-semibold ${progress.status === 'SOLVED' ? 'text-emerald-800' : 'text-indigo-900'}`}
            >
              {progress.status === 'SOLVED'
                ? `Nice thinking! You earned ${progress.score} points.`
                : progress.status === 'EXHAUSTED'
                  ? 'A good effort. Here’s the idea behind it.'
                  : 'Here’s how it works.'}
            </p>
            <p className="mt-3 text-sm font-semibold text-slate-800">
              Answer: {progress.result.answer}
            </p>
            <p className="mt-2 text-sm leading-7 text-slate-600">
              {progress.result.explanation}
            </p>
            <p className="mt-4 text-xs font-medium text-slate-500">
              Your result is saved. Come back tomorrow for something new.
            </p>
          </div>
        )}
        {!finished && (
          <div className="mt-6 border-t border-slate-100 pt-4">
            {reveal ? (
              <div className="rounded-xl bg-slate-50 p-4">
                <p className="text-xs leading-6 text-slate-600">
                  Reveal the solution? This ends today’s challenge without
                  marking it as solved.
                </p>
                <div className="mt-3 flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={() => setReveal(false)}
                    disabled={working}
                    className={secondaryButton}
                  >
                    Keep trying
                  </button>
                  <button
                    type="button"
                    onClick={() => act('reveal')}
                    disabled={working || loading}
                    className={secondaryButton}
                  >
                    Reveal solution
                  </button>
                </div>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => setReveal(true)}
                disabled={working || loading}
                className="text-xs text-slate-400 underline decoration-slate-200 underline-offset-4 hover:text-slate-600"
              >
                Show me the solution
              </button>
            )}
          </div>
        )}
      </section>
      <section
        className="rounded-2xl border border-slate-200 bg-white p-5"
        aria-label="Recent challenges"
      >
        <h2 className="text-sm font-semibold text-slate-800">
          Your recent challenges
        </h2>
        {data.recent.length ? (
          <ul className="mt-3 divide-y divide-slate-100">
            {data.recent.map((entry) => (
              <li
                key={entry.day}
                className="flex items-center justify-between gap-4 py-3"
              >
                <div className="min-w-0">
                  <p className="truncate text-xs font-medium text-slate-700">
                    {entry.title}
                  </p>
                  <p className="mt-1 text-[10px] text-slate-400">
                    {dateLabel(entry.day)} · {entry.category}
                  </p>
                </div>
                <span
                  className={`shrink-0 rounded-full px-2.5 py-1 text-[10px] font-semibold ${entry.status === 'SOLVED' ? 'bg-emerald-50 text-emerald-700' : 'bg-slate-100 text-slate-500'}`}
                >
                  {entry.status === 'SOLVED'
                    ? `${entry.score} pts`
                    : entry.status === 'IN_PROGRESS'
                      ? 'In progress'
                      : entry.status === 'REVEALED'
                        ? 'Revealed'
                        : 'Attempted'}
                </span>
              </li>
            ))}
          </ul>
        ) : (
          <p className="mt-3 text-xs leading-6 text-slate-400">
            Your puzzle journey starts here. Try today’s challenge to begin.
          </p>
        )}
      </section>
    </div>
  )
}
