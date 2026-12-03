import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { api } from '../../../lib/api.js'
import { frameFrom, cameraMessage } from './camera.js'

const post = (session, action, body, keepalive = false) =>
  api('/exams/' + session.id + '/' + action, {
    method: 'POST',
    headers: { 'X-Exam-Access': session.token },
    body,
    keepalive,
  })

export default function ExamRoom({
  attempt,
  camera,
  user,
  onReconnect,
  onEnd,
}) {
  const [answers, setAnswers] = useState(() => attempt.questions.map(() => '')),
    [index, setIndex] = useState(0)
  const [remaining, setRemaining] = useState(() =>
      Math.ceil(
        (Date.parse(attempt.deadline) - Date.parse(attempt.serverNow)) / 1000,
      ),
    ),
    [warnings, setWarnings] = useState(0),
    [notice, setNotice] = useState('')
  const [paused, setPaused] = useState(attempt.interrupted),
    [cameraLost, setCameraLost] = useState(false)
  const [saved, setSaved] = useState('No changes yet'),
    [asking, setAsking] = useState(false),
    [sending, setSending] = useState(false)
  const session = useRef({
    answers,
    seq: 1,
    ack: 1,
    frame: 0,
    closed: false,
    sending: false,
    started: null,
  })
  const video = useRef(null)
  function handle(data) {
    if (session.current.closed) return
    if (data.status !== 'ACTIVE') {
      session.current.closed = true
      onEnd()
      return
    }
    setWarnings(data.warnings)
  }
  useEffect(() => {
    const s = session.current
    let mounted = true,
      checking = false,
      saving = false,
      lastEvent = 0,
      transportFailure = 0
    s.started ??= performance.now()
    const started = s.started,
      duration = Date.parse(attempt.deadline) - Date.parse(attempt.serverNow)
    const seconds = () =>
      Math.max(0, Math.ceil((duration - (performance.now() - started)) / 1000))
    const root = document.getElementById('root'),
      player = video.current,
      previous = root?.inert
    if (root) root.inert = true
    player.srcObject = camera.stream
    function apply(data) {
      if (!mounted || s.closed) return
      if (data.status !== 'ACTIVE') {
        s.closed = true
        onEnd()
        return
      }
      setWarnings(data.warnings)
    }
    const save = async () => {
      if (saving || s.closed || s.sending || s.ack >= s.seq) return
      saving = true
      try {
        const res = await post(attempt, 'save', {
          seq: s.seq,
          answers: s.answers,
        })
        if (mounted) {
          apply(res)
          s.ack = Math.max(s.ack, res.savedSeq)
          setSaved(s.ack >= s.seq ? 'All answers saved' : 'Saving…')
        }
      } catch {
        if (mounted) setSaved('Save interrupted · retrying')
      } finally {
        saving = false
      }
    }
    const check = async () => {
      if (
        checking ||
        s.closed ||
        document.hidden ||
        !document.hasFocus() ||
        !document.fullscreenElement
      )
        return
      checking = true
      try {
        const data = await post(attempt, 'camera', {
          seq: ++s.frame,
          frame: frameFrom(camera),
        })
        if (!mounted) return
        apply(data)
        setCameraLost(data.signal === 'frozen')
        transportFailure = 0
        if (data.signal !== 'clear') setNotice(cameraMessage[data.signal])
        else setNotice('')
      } catch (e) {
        if (!mounted) return
        if (e.status === 401 || e.status === 403) {
          s.closed = true
          onEnd()
          return
        }
        transportFailure++
        setNotice(e.message)
        if (transportFailure >= 2) setCameraLost(true)
        // Even a disconnected physical camera must eventually observe the final server status.
        try {
          const list = await api('/exams')
          const row = list.items.find((x) => x.id === attempt.id)
          if (row) apply(row)
        } catch {
          /* Retry on next camera tick. */
        }
      } finally {
        checking = false
      }
    }
    const report = (signal, message) => {
      if (s.closed || Date.now() - lastEvent < 1200) return
      lastEvent = Date.now()
      setNotice(message)
      void save()
      void post(
        attempt,
        'incident',
        { signal, eventId: crypto.randomUUID() },
        true,
      )
        .then(apply)
        .catch(() => {})
    }
    const leave = () => {
      if (s.closed) return
      setPaused(true)
      report('left_room', 'Stay in the fullscreen exam window.')
    }
    const visibility = () => {
      if (document.hidden) leave()
    }
    const fullscreen = () => {
      if (!document.fullscreenElement) leave()
    }
    const clipboard = (e) => {
      e.preventDefault()
      report('clipboard', 'Copy, paste and dropping content are restricted.')
    }
    const prevent = (e) => e.preventDefault()
    const keys = (e) => {
      const key = e.key.toLowerCase(),
        modified = e.ctrlKey || e.metaKey
      if (modified && ['v', 'c', 'x'].includes(key)) {
        clipboard(e)
        return
      }
      if (key === 'printscreen' || (modified && ['p', 's'].includes(key))) {
        e.preventDefault()
        report('capture', 'Printing and screen capture are restricted.')
      } else if (
        (modified && ['l', 't', 'n', 'r', 'w'].includes(key)) ||
        key === 'f5' ||
        (e.altKey && ['arrowleft', 'arrowright'].includes(key))
      ) {
        e.preventDefault()
        report('navigation', 'Stay on this paper until submission.')
      }
    }
    const print = () => {
      report('capture', 'Printing is restricted.')
    }
    const back = () => {
      history.pushState(history.state, '', location.href)
      leave()
    }
    if (!history.state?.examRoom)
      history.pushState({ ...history.state, examRoom: true }, '', location.href)
    if (attempt.interrupted || !document.fullscreenElement || document.hidden)
      leave()
    const bindings = [
      [document, 'visibilitychange', visibility],
      [document, 'fullscreenchange', fullscreen],
      [window, 'blur', leave],
      [window, 'popstate', back],
      [window, 'pagehide', leave],
      [window, 'beforeprint', print],
      [document, 'keydown', keys],
      [
        document,
        'keyup',
        (e) => {
          if (e.key === 'PrintScreen') keys(e)
        },
      ],
      [document, 'contextmenu', prevent],
      ...['copy', 'cut', 'paste', 'drop', 'dragstart'].map((type) => [
        document,
        type,
        clipboard,
      ]),
    ]
    for (const [target, type, fn] of bindings)
      target.addEventListener(type, fn, true)
    const timers = [
      setInterval(check, 4500),
      setInterval(save, 2000),
      setInterval(() => {
        const left = seconds()
        setRemaining(left)
        if (left === 0 && !s.closed) {
          setCameraLost(true)
          void check()
        }
      }, 1000),
    ]
    return () => {
      mounted = false
      timers.forEach(clearInterval)
      player.srcObject = null
      for (const [target, type, fn] of bindings)
        target.removeEventListener(type, fn, true)
      if (root) root.inert = previous
    }
  }, [attempt, camera, onEnd])
  function edit(text) {
    const next = [...session.current.answers]
    next[index] = text
    session.current.answers = next
    session.current.seq++
    setAnswers(next)
    setSaved('Saving…')
  }
  async function resume() {
    try {
      if (!document.fullscreenElement)
        await document.documentElement.requestFullscreen()
      if (document.hasFocus() && !document.hidden) setPaused(false)
    } catch {
      setNotice('Return to fullscreen to continue.')
    }
  }
  async function submit() {
    const s = session.current
    if (s.sending || s.closed) return
    s.sending = true
    setSending(true)
    try {
      handle(
        await post(attempt, 'submit', { seq: ++s.seq, answers: s.answers }),
      )
    } catch (e) {
      setNotice(e.message)
      setSending(false)
      s.sending = false
    }
  }
  const done = answers.filter((a) => a.trim()).length,
    question = attempt.questions[index]
  return createPortal(
    <main
      className="exam-room"
      aria-label="Supervised exam"
      role="dialog"
      aria-modal="true"
    >
      <header>
        <div>
          <small>Examination hall</small>
          <h1>{attempt.title}</h1>
        </div>
        <div className="exam-clock" aria-label="Time remaining">
          {Math.floor(remaining / 60)}:{String(remaining % 60).padStart(2, '0')}
        </div>
      </header>
      <div className="exam-desk">
        <aside>
          <video
            ref={video}
            muted
            autoPlay
            playsInline
            aria-label="Live camera"
          />
          <p>Camera supervision</p>
          <p role="status">{warnings} of 3 warnings</p>
          <hr />
          <h2>Your paper</h2>
          <p>
            {done} of {answers.length} answered
          </p>
          <nav aria-label="Questions">
            {answers.map((value, i) => (
              <button
                key={i}
                disabled={paused || cameraLost || sending}
                aria-label={
                  'Question ' + (i + 1) + (value.trim() ? ', answered' : '')
                }
                aria-current={index === i ? 'step' : undefined}
                onClick={() => {
                  setIndex(i)
                  setAsking(false)
                }}
              >
                {i + 1}
              </button>
            ))}
          </nav>
        </aside>
        <section className="exam-writing">
          {(notice || warnings > 0) && (
            <p role="status" className="exam-message">
              {notice || 'Recorded warnings: ' + warnings + ' of 3.'}
            </p>
          )}
          {paused || cameraLost ? (
            <div>
              <h2>Paper paused</h2>
              <p>
                {paused
                  ? 'Return to the fullscreen exam window.'
                  : 'Waiting for a live camera check. The exam clock continues.'}
              </p>
              {paused && (
                <button className="exam-primary" onClick={resume}>
                  Return to paper
                </button>
              )}
              {cameraLost && (
                <button
                  className="exam-secondary"
                  onClick={() =>
                    onReconnect().catch((e) => setNotice(e.message))
                  }
                >
                  Reconnect camera
                </button>
              )}
            </div>
          ) : (
            <>
              <div className="exam-meta">
                <span>
                  Question {index + 1} / {answers.length}
                </span>
                <span>{question.marks} marks</span>
              </div>
              <h2>{question.prompt}</h2>
              <label htmlFor="exam-response">Your written answer</label>
              <textarea
                id="exam-response"
                maxLength={10000}
                spellCheck={false}
                autoComplete="off"
                disabled={sending}
                value={answers[index]}
                onChange={(e) => edit(e.target.value)}
                placeholder="Explain your reasoning here…"
              />
              <div className="exam-meta">
                <span role="status">{saved}</span>
                <span>{user.first_name}</span>
              </div>
              <div className="exam-actions">
                <button
                  className="exam-secondary"
                  disabled={index === 0 || sending}
                  onClick={() => setIndex(index - 1)}
                >
                  Previous
                </button>
                {index < answers.length - 1 && (
                  <button
                    className="exam-secondary"
                    disabled={sending}
                    onClick={() => setIndex(index + 1)}
                  >
                    Next question
                  </button>
                )}
                <button
                  className="exam-primary"
                  disabled={sending}
                  onClick={() => setAsking(true)}
                >
                  Finish paper
                </button>
              </div>
              {asking && (
                <div className="exam-rules">
                  <h3>Submit your paper?</h3>
                  <p>
                    {done} of {answers.length} answers are filled in. Submission
                    is final.
                  </p>
                  <div className="exam-actions">
                    <button
                      className="exam-secondary"
                      disabled={sending}
                      onClick={() => setAsking(false)}
                    >
                      Keep writing
                    </button>
                    <button
                      className="exam-primary"
                      disabled={sending}
                      onClick={submit}
                    >
                      {sending ? 'Submitting…' : 'Submit for review'}
                    </button>
                  </div>
                </div>
              )}
            </>
          )}
        </section>
      </div>
    </main>,
    document.body,
  )
}
