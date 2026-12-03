import { useCallback, useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { api } from '../../../lib/api.js'
import { useLeaderboard } from './useLeaderboard.js'
const minutes = (seconds) =>
  `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`
const quizRequest = (attempt, action, body, keepalive = false) =>
  api(`/quizzes/attempts/${attempt.id}/${action}`, {
    method: 'POST',
    headers: { 'X-Quiz-Access': attempt.accessToken },
    body,
    keepalive,
  })
function ActiveQuiz({ attempt, user, onEnd }) {
  const [answers, setAnswers] = useState({}),
    [index, setIndex] = useState(0),
    [notice, setNotice] = useState(''),
    [remaining, setRemaining] = useState(900),
    [submitting, setSubmitting] = useState(false)
  const current = useRef({
      live: true,
      answers: {},
      seq: 0,
      submitting: false,
    }),
    endCallback = useRef(onEnd),
    cleanupTimer = useRef(null)
  useEffect(() => {
    endCallback.current = onEnd
  }, [onEnd])
  useEffect(() => {
    clearTimeout(cleanupTimer.current)
    const state = current.current,
      root = document.getElementById('root'),
      wasInert = root?.inert
    const originalOverflow = document.body.style.overflow
    if (root) root.inert = true
    // oxlint-disable-next-line react/immutability -- Synchronize browser fullscreen state inside the mount effect.
    document.body.style.overflow = 'hidden'
    // oxlint-disable-next-line react/purity -- Capture server/browser clock offset once when the attempt mounts.
    const offset = +new Date(attempt.serverNow) - Date.now()
    const leave = () => {
      if (!state.live) return
      state.live = false
      const fallback = {
        id: attempt.id,
        quizId: attempt.quizId,
        status: 'FORFEITED',
        points: 0,
        correct: 0,
        reason: 'Left quiz screen or switched tabs',
      }
      void quizRequest(attempt, 'forfeit', {}, true)
        .then((value) => endCallback.current(value.attempt))
        .catch(() => {})
      endCallback.current(fallback)
    }
    const visibility = () => {
      if (document.hidden) leave()
    }
    const fullscreen = () => {
      if (!document.fullscreenElement) leave()
    }
    const block = (event) => {
      event.preventDefault()
      setNotice(
        'Copy, paste, selection and printing are disabled during this quiz.',
      )
    }
    const keyboard = (event) => {
      if (event.key === 'PrintScreen') {
        event.preventDefault()
        leave()
        return
      }
      if (
        (event.ctrlKey || event.metaKey) &&
        ['c', 'v', 'x', 'a', 'p', 's', 't', 'n'].includes(
          event.key.toLowerCase(),
        )
      ) {
        event.preventDefault()
        if (['t', 'n'].includes(event.key.toLowerCase())) leave()
        else block(event)
      }
    }
    for (const name of [
      'copy',
      'cut',
      'paste',
      'contextmenu',
      'dragstart',
      'selectstart',
    ])
      document.addEventListener(name, block, true)
    document.addEventListener('keydown', keyboard, true)
    document.addEventListener('visibilitychange', visibility)
    document.addEventListener('fullscreenchange', fullscreen)
    for (const name of ['pagehide', 'popstate', 'beforeunload', 'blur'])
      window.addEventListener(name, leave)
    let heartbeating = false
    const heartbeat = async () => {
      if (!state.live || heartbeating) return
      heartbeating = true
      try {
        const result = await quizRequest(attempt, 'heartbeat', {
          seq: ++state.seq,
          answers: state.answers,
        })
        if (result.attempt.status !== 'ACTIVE' && state.live) {
          state.live = false
          endCallback.current(result.attempt)
        }
      } catch {
        if (state.live)
          setNotice(
            'Connection interrupted. Reconnect immediately; the server closes unattended attempts after 20 seconds.',
          )
      } finally {
        heartbeating = false
      }
    }
    const heartbeatTimer = setInterval(heartbeat, 5000)
    const clock = setInterval(() => {
      const seconds = Math.max(
        0,
        Math.ceil((+new Date(attempt.deadline) - Date.now() - offset) / 1000),
      )
      setRemaining(seconds)
      if (!seconds && state.live && !state.submitting) void submit()
    }, 500)
    void heartbeat()
    return () => {
      clearInterval(heartbeatTimer)
      clearInterval(clock)
      for (const name of [
        'copy',
        'cut',
        'paste',
        'contextmenu',
        'dragstart',
        'selectstart',
      ])
        document.removeEventListener(name, block, true)
      document.removeEventListener('keydown', keyboard, true)
      document.removeEventListener('visibilitychange', visibility)
      document.removeEventListener('fullscreenchange', fullscreen)
      for (const name of ['pagehide', 'popstate', 'beforeunload', 'blur'])
        window.removeEventListener(name, leave)
      if (root) root.inert = wasInert
      document.body.style.overflow = originalOverflow
      // React StrictMode replays mount effects. Only a real unmount ends the
      // attempt; the immediately replayed setup cancels this deferred cleanup.
      cleanupTimer.current = setTimeout(() => {
        if (state.live) leave()
        if (document.fullscreenElement)
          void document.exitFullscreen().catch(() => {})
      }, 0)
    }
    // Attempt identity is immutable; refs hold current answers and completion callback.
    // oxlint-disable-next-line react-hooks/exhaustive-deps
  }, [attempt.id])
  async function submit() {
    const state = current.current
    if (!state.live || state.submitting) return
    state.submitting = true
    setSubmitting(true)
    try {
      const result = await quizRequest(attempt, 'submit', {
        seq: ++state.seq,
        answers: state.answers,
      })
      state.live = false
      endCallback.current(result.attempt)
    } catch (error) {
      setNotice(error.message)
      state.submitting = false
      setSubmitting(false)
    }
  }
  const question = attempt.questions[index]
  return createPortal(
    <div
      className="fixed inset-0 z-[9999] flex select-none flex-col overflow-auto bg-slate-50 text-slate-900"
      aria-label="Fullscreen quiz"
    >
      <style>{'@media print { body { visibility:hidden !important; } }'}</style>
      <header className="flex shrink-0 items-center justify-between gap-4 border-b bg-white px-6 py-4">
        <div>
          <p className="text-[10px] uppercase tracking-widest text-indigo-600 font-bold">
            Quiz in progress
          </p>
          <h1 className="font-display text-lg font-semibold">
            Stay focused. You’ve got this.
          </h1>
        </div>
        <span
          className={`rounded-xl px-4 py-2 font-mono text-xl font-bold ${remaining < 120 ? 'bg-rose-100 text-rose-700' : 'bg-indigo-50 text-indigo-700'}`}
        >
          {minutes(remaining)}
        </span>
      </header>
      <main className="mx-auto flex w-full max-w-4xl flex-1 flex-col gap-6 p-6 sm:p-10">
        <div className="flex flex-wrap gap-2">
          {attempt.questions.map((q, i) => (
            <button
              key={q.id}
              type="button"
              onClick={() => setIndex(i)}
              className={`size-10 rounded-lg border text-sm font-semibold ${index === i ? 'border-indigo-600 bg-indigo-600 text-white' : answers[q.id] ? 'border-emerald-200 bg-emerald-50 text-emerald-800' : 'bg-white border-slate-200'}`}
              aria-label={`Question ${i + 1}${answers[q.id] ? ', answered' : ''}`}
            >
              {i + 1}
            </button>
          ))}
        </div>
        <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm sm:p-8">
          <p className="mb-4 text-xs font-medium text-slate-500">
            Question {index + 1} of {attempt.questions.length} ·{' '}
            {question.subject}
          </p>
          <h2 className="mb-6 whitespace-pre-wrap text-lg font-semibold leading-relaxed">
            {question.prompt}
          </h2>
          <fieldset disabled={submitting} className="grid gap-3">
            <legend className="sr-only">Choose one answer</legend>
            {question.options.map((option, i) => (
              <label
                key={option.id}
                className={`flex cursor-pointer items-center gap-4 rounded-xl border p-4 ${answers[question.id] === option.id ? 'border-indigo-600 bg-indigo-50' : 'border-slate-200 hover:bg-slate-50'}`}
              >
                <input
                  type="radio"
                  name={question.id}
                  checked={answers[question.id] === option.id}
                  onChange={() => {
                    const next = {
                      ...current.current.answers,
                      [question.id]: option.id,
                    }
                    current.current.answers = next
                    setAnswers(next)
                  }}
                />
                <span className="text-slate-400 font-mono text-xs">
                  {String.fromCharCode(65 + i)}
                </span>
                <span className="text-sm">{option.label}</span>
              </label>
            ))}
          </fieldset>
        </section>
        {notice && (
          <p
            role="status"
            className="rounded-lg bg-amber-50 p-3 text-xs text-amber-900"
          >
            {notice}
          </p>
        )}
        <div className="flex flex-wrap items-center justify-between gap-4">
          <button
            type="button"
            disabled={index === 0}
            onClick={() => setIndex((i) => i - 1)}
            className="rounded-lg border bg-white px-4 py-2 text-sm disabled:opacity-40"
          >
            Previous
          </button>
          <span className="text-xs text-slate-500">
            {Object.keys(answers).length}/{attempt.questions.length} answered
          </span>
          {index < attempt.questions.length - 1 ? (
            <button
              type="button"
              onClick={() => setIndex((i) => i + 1)}
              className="rounded-lg bg-indigo-600 px-5 py-2 text-sm font-semibold text-white"
            >
              Next
            </button>
          ) : (
            <button
              type="button"
              onClick={submit}
              disabled={submitting}
              className="rounded-lg bg-emerald-600 px-5 py-2 text-sm font-semibold text-white disabled:opacity-50"
            >
              {submitting ? 'Submitting…' : 'Submit quiz'}
            </button>
          )}
        </div>
        <footer className="mt-auto text-center text-[11px] text-slate-400">
          {user?.first_name} · Individual attempt · Leaving this screen ends
          your quiz
        </footer>
      </main>
    </div>,
    document.body,
  )
}
export default function QuizPage({ user, onOpenProfile }) {
  const [data, setData] = useState(null),
    [error, setError] = useState(''),
    [accepted, setAccepted] = useState(false),
    [starting, setStarting] = useState(false),
    [active, setActive] = useState(null)
  const pending = useRef({ waiting: false, left: false, entered: false })
  const reload = useCallback(
    () =>
      api('/quizzes')
        .then((value) => {
          setError('')
          setData(value)
        })
        .catch((e) => setError(e.message)),
    [],
  )
  useEffect(() => {
    void reload()
    const refresh = () => void reload()
    window.addEventListener('school-group-updated', refresh)
    return () => window.removeEventListener('school-group-updated', refresh)
  }, [reload])
  const quizId = data?.attempt?.quizId || data?.quiz?.id
  const { board, live } = useLeaderboard(quizId, !active)
  useEffect(() => {
    if (active) return
    const timer = setInterval(
      reload,
      data?.attempt?.status === 'ACTIVE' ? 15000 : 60000,
    )
    window.addEventListener('focus', reload)
    return () => {
      clearInterval(timer)
      window.removeEventListener('focus', reload)
    }
  }, [active, data?.attempt?.status, reload])
  useEffect(() => {
    const check = () => {
      if (
        pending.current.waiting &&
        (document.hidden ||
          (pending.current.entered && !document.fullscreenElement))
      )
        pending.current.left = true
    }
    document.addEventListener('visibilitychange', check)
    document.addEventListener('fullscreenchange', check)
    return () => {
      document.removeEventListener('visibilitychange', check)
      document.removeEventListener('fullscreenchange', check)
    }
  }, [])
  async function start() {
    if (starting || !accepted) return
    if (!document.documentElement.requestFullscreen) {
      setError(
        'This browser does not support the fullscreen quiz. Please use a compatible desktop browser.',
      )
      return
    }
    setError('')
    setStarting(true)
    pending.current = { waiting: true, left: false, entered: false }
    try {
      await document.documentElement.requestFullscreen()
      pending.current.entered = true
      const attempt = await api(`/quizzes/${data.quiz.id}/start`, {
        method: 'POST',
        body: { accepted: true },
      })
      if (
        pending.current.left ||
        document.hidden ||
        !document.fullscreenElement
      ) {
        await quizRequest(attempt, 'forfeit', {}, true)
        await reload()
        return
      }
      setActive(attempt)
    } catch (e) {
      setError(e.message)
      if (document.fullscreenElement)
        void document.exitFullscreen().catch(() => {})
    } finally {
      pending.current.waiting = false
      setStarting(false)
    }
  }
  const finish = useCallback((attempt) => {
    setActive(null)
    setData((previous) => ({ ...previous, attempt }))
    window.dispatchEvent(new Event('quiz-updated'))
  }, [])
  if (active) return <ActiveQuiz attempt={active} user={user} onEnd={finish} />
  const attempt = data?.attempt
  return (
    <div className="@container flex min-h-full flex-1 flex-col gap-5 p-5 sm:p-8">
      <header>
        <p className="text-xs font-semibold uppercase tracking-widest text-blue-600">
          A fresh challenge
        </p>
        <h1 className="font-display mt-2 text-2xl font-semibold text-slate-900">
          Quiz
        </h1>
        <p className="mt-2 text-sm text-slate-500">
          Mix your subjects. Test your thinking. Quizzes are conducted once a
          month.
        </p>
      </header>
      {error && (
        <div
          role="alert"
          className="rounded-xl bg-rose-50 p-4 text-sm text-rose-700"
        >
          {error}{' '}
          <button
            type="button"
            onClick={reload}
            className="ml-2 font-semibold underline"
          >
            Retry
          </button>
          <button
            type="button"
            onClick={onOpenProfile}
            className="ml-2 font-semibold underline"
          >
            Open Profile
          </button>
        </div>
      )}
      {!data && !error && (
        <p className="text-sm text-slate-500">Preparing your quiz…</p>
      )}
      {data && !data.quiz && (
        <section className="rounded-2xl border border-dashed border-blue-200 bg-blue-50/40 p-8 text-center">
          <h2 className="font-display text-lg font-semibold text-slate-900">
            No quiz available
          </h2>
          <p className="mt-2 text-sm text-slate-500">
            Quizzes are conducted once a month. The next quiz will appear here
            when it is announced.
          </p>
        </section>
      )}
      {data?.quiz && (
        <>
          <section className="rounded-2xl border border-blue-100 bg-gradient-to-br from-indigo-950 to-blue-800 p-6 text-white">
            <p className="text-xs text-blue-200">{data.quiz.day}</p>
            <h2 className="font-display mt-2 text-xl font-semibold">
              {data.quiz.title}
            </h2>
            <div className="mt-4 flex flex-wrap gap-3 text-xs text-blue-100">
              <span>{data.quiz.questions} questions</span>
              <span>15 minutes</span>
              <span>{data.quiz.maxPoints} points</span>
              <span>One attempt per month</span>
            </div>
          </section>
          {attempt ? (
            <section
              className={`rounded-xl border p-5 ${attempt.status === 'FORFEITED' ? 'border-rose-200 bg-rose-50' : 'border-emerald-200 bg-emerald-50'}`}
            >
              <h2 className="font-semibold text-slate-900">
                {attempt.status === 'ACTIVE'
                  ? 'This quiz has already been started'
                  : attempt.status === 'FORFEITED'
                    ? 'Quiz closed — attempt ended'
                    : `Your score: ${attempt.points} / ${data.quiz.maxPoints}`}
              </h2>
              <p className="mt-2 text-sm text-slate-600">
                {attempt.status === 'ACTIVE'
                  ? 'An attempt cannot be reopened or restarted. An unattended session closes automatically.'
                  : attempt.reason}
              </p>
              {['SUBMITTED', 'TIMED_OUT'].includes(attempt.status) && (
                <p className="mt-2 text-xs text-emerald-800">
                  {attempt.correct} correct. Your score appears immediately;
                  leaderboard publication happens automatically, normally within
                  seconds and with a target maximum of 10 minutes.
                </p>
              )}
              <p className="mt-2 text-xs text-slate-500">
                Your attempt for this month is complete. The next quiz will
                appear when announced.
              </p>
            </section>
          ) : (
            <section className="rounded-2xl border border-slate-200 bg-white p-5 space-y-4">
              <h2 className="font-semibold text-slate-900">
                Read before you start
              </h2>
              <ol className="list-decimal space-y-2 pl-5 text-sm leading-relaxed text-slate-600">
                <li>
                  You have 15 minutes for {data.quiz.questions} multiple-choice
                  questions drawn from different parts of your subjects. Your
                  previously covered lessons do not limit this quiz.
                </li>
                <li>
                  Each correct answer earns 10 points. Incorrect and unanswered
                  questions earn zero; there is no negative marking. Unanswered
                  questions are allowed.
                </li>
                <li>
                  The quiz opens in fullscreen. Switching tabs or windows, using
                  Back, refreshing, closing the page, or leaving fullscreen ends
                  your attempt. You cannot retake it.
                </li>
                <li>
                  Stay connected. Answers are saved every 5 seconds. A session
                  without a heartbeat for 20 seconds is closed. At the time
                  limit, the last saved answers are submitted automatically.
                </li>
                <li>
                  Copy, cut, paste, text selection and printing are blocked. Do
                  not use external help, another device, screen capture or
                  developer tools. A web app cannot reliably block
                  operating-system screenshots.
                </li>
                <li>
                  Rankings use points first, then completion time. Scores
                  publish as soon as processed, with a target maximum delay of
                  10 minutes. The leaderboard updates live; you do not need to
                  refresh.
                </li>
                <li>
                  Quizzes are conducted once a month. New attempts close 15
                  minutes before the announced closing time. Changing profile
                  details never grants another attempt in the same month.
                </li>
              </ol>
              <label className="flex items-start gap-3 rounded-lg bg-slate-50 p-3 text-xs text-slate-700">
                <input
                  type="checkbox"
                  checked={accepted}
                  onChange={(e) => setAccepted(e.target.checked)}
                />
                <span>
                  I understand the rules, time limit and single-attempt policy.
                  I am ready to enter fullscreen.
                </span>
              </label>
              <button
                type="button"
                onClick={start}
                disabled={
                  !accepted ||
                  starting ||
                  +new Date(data.serverNow) < +new Date(data.quiz.opensAt)
                }
                className="rounded-xl bg-blue-600 px-6 py-2.5 text-sm font-semibold text-white disabled:opacity-40"
              >
                {starting ? 'Starting…' : 'Start quiz'}
              </button>
            </section>
          )}
          <section className="rounded-2xl border border-slate-200 bg-white overflow-hidden">
            <div className="flex items-center justify-between border-b p-5">
              <h2 className="font-semibold text-slate-900">Leaderboard</h2>
              <span
                className={`text-xs ${live ? 'text-emerald-700' : 'text-slate-500'}`}
              >
                {live ? '● Live' : 'Reconnecting…'}
              </span>
            </div>
            <p className="px-5 pt-4 text-xs text-slate-500">
              Updates as results are processed, within a target of 10 minutes.
              Points rank first; faster completion breaks ties.
            </p>
            {board?.yourRank && (
              <p className="px-5 pt-3 text-sm font-semibold text-indigo-700">
                Your rank: #{board.yourRank} of {board.total}
              </p>
            )}
            {board?.publicationPending && (
              <p className="px-5 pt-3 text-xs text-amber-700">
                Your result is queued for publication. Your points are already
                saved.
              </p>
            )}
            {board?.entries?.length ? (
              <table className="mt-4 w-full text-left text-sm">
                <thead className="bg-slate-50 text-xs text-slate-500">
                  <tr>
                    <th className="p-4">Rank</th>
                    <th>Learner</th>
                    <th>Points</th>
                    <th>Time</th>
                  </tr>
                </thead>
                <tbody>
                  {board.entries.map((entry) => (
                    <tr
                      key={entry.rank}
                      className={`border-t border-slate-100 ${entry.isYou ? 'bg-indigo-50 font-semibold' : ''}`}
                    >
                      <td className="p-4">#{entry.rank}</td>
                      <td>
                        {entry.name}
                        {entry.isYou ? ' (you)' : ''}
                      </td>
                      <td>{entry.points}</td>
                      <td>{minutes(Math.floor(entry.elapsedMs / 1000))}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            ) : (
              <p className="p-5 text-sm text-slate-400">
                No published results yet. Be the first to take this month’s
                quiz.
              </p>
            )}
          </section>
        </>
      )}
    </div>
  )
}
