import { useCallback, useEffect, useRef, useState } from 'react'
import { api } from '../../../lib/api.js'
import { openCamera, stopCamera, frameFrom, cameraMessage } from './camera.js'
import ExamRoom from './ExamRoom.jsx'
import './exams.css'

const kinds = {
  MONTHLY: 'Monthly paper',
  HALF: 'Half-portion exam',
  FULL: 'Full-portion exam',
}
const statuses = {
  READY: 'Available',
  ACTIVE: 'In progress',
  SUBMITTED: 'Awaiting review',
  FAILED: 'Failed after three warnings',
  PUBLISHED: 'Result published',
}

export function CameraPreview({ camera }) {
  const ref = useRef(null)
  useEffect(() => {
    const element = ref.current
    element.srcObject = camera?.stream || null
    return () => {
      element.srcObject = null
    }
  }, [camera])
  return (
    <video
      ref={ref}
      autoPlay
      muted
      playsInline
      aria-label="Your live camera preview"
    />
  )
}

export default function ExamsPage({ user }) {
  const [items, setItems] = useState(null),
    [listError, setListError] = useState('')
  const [camera, setCamera] = useState(null),
    [signal, setSignal] = useState(''),
    [notice, setNotice] = useState('')
  const [busy, setBusy] = useState(''),
    [accepted, setAccepted] = useState(false),
    [selected, setSelected] = useState(null)
  const [attempt, setAttempt] = useState(null)
  const device = useRef(null),
    mounted = useRef(false),
    pending = useRef(false)
  const reload = useCallback(async () => {
    try {
      const data = await api('/exams')
      if (mounted.current) {
        setItems(data.items)
        setListError('')
      }
    } catch (e) {
      if (mounted.current) setListError(e.message)
    }
  }, [])
  useEffect(() => {
    mounted.current = true
    return () => {
      mounted.current = false
      stopCamera(device.current)
      device.current = null
    }
  }, [])
  useEffect(() => {
    if (attempt) return
    const initial = setTimeout(reload, 0),
      timer = setInterval(reload, 30000)
    window.addEventListener('focus', reload)
    return () => {
      clearTimeout(initial)
      clearInterval(timer)
      window.removeEventListener('focus', reload)
    }
  }, [attempt, reload])
  const disconnect = () => {
    stopCamera(device.current)
    device.current = null
    setCamera(null)
    setSignal('')
  }
  async function check() {
    if (pending.current) return
    pending.current = true
    setBusy('check')
    setNotice('')
    setSignal('')
    try {
      let current = device.current
      if (
        !current ||
        current.stream.getVideoTracks()[0]?.readyState !== 'live'
      ) {
        stopCamera(current)
        current = await openCamera()
        if (!mounted.current) {
          stopCamera(current)
          return
        }
        device.current = current
        setCamera(current)
      }
      const { signal: reading } = await api('/exams/camera-check', {
        method: 'POST',
        body: { frame: frameFrom(current) },
      })
      if (mounted.current) setSignal(reading)
    } catch (e) {
      if (mounted.current) setNotice(e.message)
    } finally {
      pending.current = false
      if (mounted.current) setBusy('')
    }
  }
  async function start() {
    if (pending.current || !selected || !accepted || signal !== 'clear') return
    pending.current = true
    setBusy('start')
    setNotice('')
    let lostFocus = false
    const lost = () => {
      if (document.hidden || !document.fullscreenElement) lostFocus = true
    }
    const blurred = () => {
      lostFocus = true
    }
    try {
      if (!document.fullscreenEnabled)
        throw Error('Use a browser that supports fullscreen exams.')
      await document.documentElement.requestFullscreen()
      document.addEventListener('visibilitychange', lost)
      document.addEventListener('fullscreenchange', lost)
      window.addEventListener('blur', blurred)
      const data = await api('/exams/' + selected.id + '/start', {
        method: 'POST',
        body: { accepted: true, frame: frameFrom(device.current) },
      })
      if (!mounted.current) return
      if (!data.started) {
        setSignal(data.signal)
        await document.exitFullscreen()
        return
      }
      setAttempt({
        ...data,
        interrupted:
          lostFocus || document.hidden || !document.fullscreenElement,
      })
    } catch (e) {
      if (document.fullscreenElement)
        await document.exitFullscreen().catch(() => {})
      if (mounted.current) setNotice(e.message || 'Unable to enter fullscreen.')
    } finally {
      document.removeEventListener('visibilitychange', lost)
      document.removeEventListener('fullscreenchange', lost)
      window.removeEventListener('blur', blurred)
      pending.current = false
      if (mounted.current) setBusy('')
    }
  }
  const finish = useCallback(() => {
    stopCamera(device.current)
    device.current = null
    setCamera(null)
    setSignal('')
    setAttempt(null)
    setSelected(null)
    setAccepted(false)
    setNotice('')
    if (document.fullscreenElement)
      void document.exitFullscreen().catch(() => {})
    void reload()
  }, [reload])
  const reconnect = useCallback(async () => {
    if (pending.current) return
    pending.current = true
    try {
      stopCamera(device.current)
      const current = await openCamera()
      if (!mounted.current || !device.current) {
        stopCamera(current)
        return
      }
      device.current = current
      setCamera(current)
    } finally {
      pending.current = false
    }
  }, [])
  if (attempt)
    return (
      <ExamRoom
        attempt={attempt}
        user={user}
        camera={camera}
        onReconnect={reconnect}
        onEnd={finish}
      />
    )
  return (
    <main className="exam-hall">
      <header className="exam-mast">
        <div>
          <h1>Examination hall</h1>
          <p>Written exams based on what you’ve learned.</p>
        </div>
        <div className="exam-folio" aria-hidden="true">
          <i />
          <i />
          <b>✎</b>
        </div>
      </header>
      <section className="exam-section">
        <h2>Your papers</h2>
        {listError && (
          <p role="alert">
            {listError}{' '}
            <button className="exam-link" onClick={reload}>
              Retry
            </button>
          </p>
        )}
        {!items && !listError && <p>Loading papers…</p>}
        {items?.length === 0 && (
          <div className="exam-empty">
            <span className="exam-sheet-icon" aria-hidden="true">
              ≡
            </span>
            <div>
              <h3>No exams assigned</h3>
              <p>
                Your next written paper will appear here when your learning
                reaches an exam milestone.
              </p>
            </div>
          </div>
        )}
        {items?.map((item) => (
          <article className="exam-paper" key={item.id}>
            <div className="exam-meta">
              <span>{kinds[item.kind]}</span>
              <span>{statuses[item.status]}</span>
            </div>
            <h3>{item.title}</h3>
            <p>
              {item.subject} · {item.question_count} written questions ·{' '}
              {item.minutes} min
            </p>
            {item.status === 'READY' && (
              <button
                className="exam-link"
                onClick={() => {
                  setSelected(item)
                  setAccepted(false)
                  document
                    .getElementById('exam-check')
                    ?.scrollIntoView({ block: 'nearest' })
                }}
              >
                Prepare to start →
              </button>
            )}
            {item.status === 'ACTIVE' && (
              <p>Only the original exam window can continue this attempt.</p>
            )}
            {item.status === 'SUBMITTED' && (
              <p>
                {item.end_reason === 'supervision_interrupted'
                  ? 'Supervision was interrupted. Saved answers are with the review team.'
                  : 'Your saved answers are with the review team.'}
              </p>
            )}
            {item.status === 'PUBLISHED' && item.result && (
              <p>
                <strong>
                  Score {item.result.score} / {item.result.outOf}
                </strong>{' '}
                {item.result.feedback}
              </p>
            )}
          </article>
        ))}
      </section>
      <section className="exam-section">
        <h2>When exams open</h2>
        <div className="exam-milestones">
          <div>
            <span>Monthly</span>
            <h3>Practice paper</h3>
            <p>Your tutor can assign one when enough topics are covered.</p>
          </div>
          <div>
            <span>50% covered</span>
            <h3>Half portion</h3>
            <p>Required once you complete half the chapters in a subject.</p>
          </div>
          <div>
            <span>100% covered</span>
            <h3>Full portion</h3>
            <p>Required once you complete every chapter in that subject.</p>
          </div>
        </div>
      </section>
      <section id="exam-check" className="exam-check">
        <h2>{selected ? 'Prepare for ' + selected.title : 'Camera check'}</h2>
        <p>
          Sit alone, face the screen and clear books, phones and extra screens
          from view. Checking your camera does not start an exam.
        </p>
        <p>
          During an exam, the app checks still frames locally on its server. It
          keeps warning records and discards the images. Audio is off.
        </p>
        {camera && (
          <div className="exam-preview">
            <CameraPreview camera={camera} />
          </div>
        )}
        {signal && (
          <p role="status" className="exam-message">
            {cameraMessage[signal]}
          </p>
        )}
        {notice && (
          <p role="alert" className="exam-message">
            {notice}
          </p>
        )}
        <div className="exam-actions">
          <button className="exam-secondary" onClick={check} disabled={!!busy}>
            {busy === 'check'
              ? 'Checking…'
              : camera
                ? 'Check again'
                : 'Check my camera'}
          </button>
          {camera && (
            <button
              className="exam-link"
              onClick={disconnect}
              disabled={!!busy}
            >
              Turn camera off
            </button>
          )}
        </div>
        {selected && (
          <div className="exam-rules">
            <h3>Before you enter</h3>
            <ul>
              <li>
                Allow {selected.minutes} minutes. Type each answer in its box.
                Equivalent words and keyboard notation are welcome.
              </li>
              <li>
                Stay in fullscreen. Switching tabs or windows, navigating away,
                clipboard use and capture shortcuts can generate warnings.
                Operating-system screenshots cannot be reliably blocked.
              </li>
              <li>
                Repeated camera readings of an absent or turned face, another
                face, an extra screen, a phone or a book can generate a warning.
                The third warning ends the attempt as failed.
              </li>
              <li>
                Answers autosave. Reloading loses access to the paper. After 45
                seconds without a live camera check, saved work closes for
                review. At time expiry your last saved answers are submitted.
              </li>
              <li>
                The core team reviews submitted papers. Scores appear after
                publication.
              </li>
            </ul>
            <label>
              <input
                type="checkbox"
                checked={accepted}
                onChange={(e) => setAccepted(e.target.checked)}
              />{' '}
              I understand the rules and agree to camera supervision.
            </label>
            <button
              className="exam-primary"
              disabled={!accepted || signal !== 'clear' || !!busy}
              onClick={start}
            >
              {busy === 'start'
                ? 'Opening paper…'
                : 'Enter fullscreen and start'}
            </button>
          </div>
        )}
      </section>
    </main>
  )
}
