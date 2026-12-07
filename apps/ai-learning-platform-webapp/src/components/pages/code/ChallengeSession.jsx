import { useEffect, useRef, useState } from 'react'
import { api } from '../../../lib/api.js'

export function ChallengeSession({
  problem,
  code,
  language,
  pending,
  onJudged,
}) {
  const [attemptId, setAttemptId] = useState(problem.lastAttemptId || ''),
    [record, setRecord] = useState(null)
  const [posting, setPosting] = useState(false),
    [error, setError] = useState('')
  const submissionKey = useRef(null)
  const watchId =
    attemptId ||
    (pending?.challenge_id === problem.id ? pending.id : problem.lastAttemptId)
  useEffect(() => {
    if (!watchId) return
    let timer
    const cancel = new AbortController()
    async function poll() {
      try {
        const value = await api('/coding/attempts/' + watchId, {
          signal: cancel.signal,
        })
        if (cancel.signal.aborted) return
        setRecord(value)
        setError('')
        if (value.state === 'done' || value.state === 'error') {
          onJudged?.()
          return
        }
      } catch (e) {
        if (cancel.signal.aborted) return
        setError(e.message)
      }
      timer = setTimeout(poll, 2500)
    }
    void poll()
    return () => {
      cancel.abort()
      clearTimeout(timer)
    }
  }, [watchId, onJudged])
  const busy =
    posting ||
    (watchId &&
      (!record ||
        record.id !== watchId ||
        ['queued', 'working'].includes(record.state)))
  async function send(mode) {
    if (posting || !code.trim() || !language) return
    setPosting(true)
    setError('')
    // Keep the id on a lost acknowledgement, so retrying cannot double-count the program.
    const previous = submissionKey.current
    const key =
      previous?.mode === mode &&
      previous?.code === code &&
      previous?.language === language
        ? previous.key
        : crypto.randomUUID()
    submissionKey.current = { key, mode, code, language }
    try {
      const result = await api('/coding/' + problem.id + '/attempts', {
        method: 'POST',
        body: { mode, code, language, requestId: key },
      })
      submissionKey.current = null
      setAttemptId(result.id)
      setRecord(null)
    } catch (e) {
      setError(e.message)
    } finally {
      setPosting(false)
    }
  }
  const r = record?.result
  return (
    <section
      aria-label="Challenge judge"
      className="space-y-2 border-b border-slate-400/30 px-4 py-3 text-xs sm:px-5"
    >
      <div className="flex flex-wrap items-center gap-2">
        <button
          onClick={() => send('run')}
          disabled={
            busy ||
            !language ||
            !code.trim() ||
            (!!pending && pending.challenge_id !== problem.id)
          }
          className="rounded-lg border px-3 py-1.5 font-semibold disabled:opacity-40"
        >
          Run samples
        </button>
        <button
          onClick={() => send('submit')}
          disabled={
            busy ||
            !language ||
            !code.trim() ||
            (!!pending && pending.challenge_id !== problem.id)
          }
          className="rounded-lg bg-indigo-600 px-3 py-1.5 font-semibold text-white disabled:opacity-40"
        >
          Submit solution
        </button>
        {busy && <span role="status">Judging your program…</span>}
      </div>
      {error && <p role="alert">{error}</p>}
      {record?.state === 'error' && (
        <p role="alert">
          The judge could not complete this attempt. You can retry; no mark was
          recorded.
        </p>
      )}
      {r && (
        <div role="status" className="space-y-1 rounded-lg bg-slate-400/10 p-3">
          <strong>
            {record.mode === 'submit'
              ? (r.solved ? 'Solved' : 'Submission graded') +
                ' · ' +
                r.score +
                '/100'
              : 'Sample run · ' + r.passed + '/' + r.total + ' passed'}
          </strong>
          {r.compileMessage && (
            <pre className="whitespace-pre-wrap">{r.compileMessage}</pre>
          )}
          <p>
            Estimated time {r.time} · Auxiliary space {r.space}
          </p>
          <p>
            {r.runtimeMs} ms total execution · {(r.peakKiB / 1024).toFixed(1)}{' '}
            MiB peak process memory
          </p>
          {r.samples?.map((v, i) => (
            <div key={i}>
              Sample {i + 1} · {v.passed ? 'Passed' : 'Failed'}
              {!v.passed && (
                <pre className="whitespace-pre-wrap">
                  Output: {v.actual || '(empty)'}
                </pre>
              )}
            </div>
          ))}
        </div>
      )}
    </section>
  )
}
