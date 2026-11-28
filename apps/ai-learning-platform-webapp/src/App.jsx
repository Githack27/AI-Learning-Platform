import { useEffect, useRef, useState } from 'react'
import { api } from './api.js'
import { Field, PasswordField, Icon } from './components/Field.jsx'
import AccountStep from './components/AccountStep.jsx'
import LearnerStep from './components/LearnerStep.jsx'
import PreferencesStep from './components/PreferencesStep.jsx'
import './App.css'

const emptyAccount = {
  first_name: '',
  last_name: '',
  username: '',
  email: '',
  phone_number: '',
  password: '',
  confirm_password: '',
}
const defaultPreferences = {
  preferred_language_id: null,
  timezone: 'Asia/Kolkata',
  date_format: 'DD/MM/YYYY',
  goal_ids: [],
  subjects: [],
}
const steps = ['Account details', 'Learner profile', 'Other preferences']
const copy = [
  [
    'A new chapter starts here.',
    'First, a few details to make this space yours.',
  ],
  [
    'Every learner has a story.',
    'Tell us where you are. We’ll meet you there.',
  ],
  [
    'Learning, your way.',
    'A few little things to make your experience feel like you.',
  ],
]

function Brand() {
  return (
    <a href="/" className="brand" aria-label="AI Learning Platform home">
      <span className="brand-mark">
        <Icon name="independent" size={23} />
      </span>
      <span>
        learn<span className="brand-dot">.</span>
        <small>AI LEARNING PLATFORM</small>
      </span>
    </a>
  )
}
function LearningArt() {
  return (
    <svg
      className="learning-art"
      viewBox="0 0 440 340"
      fill="none"
      aria-hidden="true"
    >
      <circle cx="220" cy="162" r="124" stroke="#FFFFFF" strokeOpacity=".12" />
      <circle cx="220" cy="162" r="88" stroke="#FFFFFF" strokeOpacity=".08" />
      <path
        d="M52 234c73-131 246-177 336-119M73 92c43 137 186 218 301 155"
        stroke="#C8D5F7"
        strokeOpacity=".25"
        strokeDasharray="4 7"
      />
      <path d="m99 235 121-48 122 48-122 48-121-48Z" fill="#223D63" />
      <path d="m99 235 121 48 122-48v14l-122 49-121-49v-14Z" fill="#152C4D" />
      <path d="m130 216 90-37 91 37-91 37-90-37Z" fill="#C7D4ED" />
      <path d="m130 216 90 37 91-37v12l-91 38-90-38v-12Z" fill="#91A5CC" />
      <path d="m134 196 86-35 87 35-87 36-86-36Z" fill="#9EDFC5" />
      <path d="m134 196 86 36 87-36v14l-87 36-86-36v-14Z" fill="#5AAE91" />
      <path
        d="M220 191c-28-29-53-43-87-44V76c36 1 63 17 87 44 24-27 51-43 87-44v71c-34 1-59 15-87 44Z"
        fill="#F2F5FE"
      />
      <path
        d="M220 120v71c25-28 53-43 87-44V76c-36 1-63 17-87 44Z"
        fill="#D3DFF8"
      />
      <path
        d="M148 96c22 3 39 13 57 30m-57-13c22 3 39 13 57 30m-57-13c22 3 39 13 57 30M236 126c17-16 35-25 54-29m-54 45c17-16 35-25 54-29m-54 45c17-16 35-25 54-29"
        stroke="#A0B2D4"
        strokeWidth="3"
        strokeLinecap="round"
      />
      <rect
        x="302"
        y="45"
        width="46"
        height="46"
        rx="14"
        fill="#9EDFC5"
        transform="rotate(12 302 45)"
      />
      <path d="m318 59 2 8 8 3-8 2-3 8-2-8-8-3 8-2 3-8Z" fill="#153F38" />
      <circle cx="99" cy="154" r="23" fill="#BAAAF0" />
      <path
        d="m90 154 6 6 12-13"
        stroke="#392E66"
        strokeWidth="3"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <circle cx="224" cy="34" r="4" fill="#9EDFC5" />
      <circle cx="358" cy="193" r="5" fill="#BAAAF0" />
      <circle cx="138" cy="60" r="3" fill="#BAAAF0" />
      <path
        d="M63 201h10m-5-5v10M350 270h12m-6-6v12"
        stroke="#9EDFC5"
        strokeWidth="2"
      />
    </svg>
  )
}
function Sidebar() {
  return (
    <aside className="sidebar">
      <Brand />
      <div className="sidebar-content">
        <span className="eyebrow">
          A LITTLE CURIOSITY. ENDLESS POSSIBILITY.
        </span>
        <h1>
          Your next chapter
          <br />
          starts with <em>you.</em>
        </h1>
        <p>
          A space to explore new ideas, build real skills, and become who you
          want to be.
        </p>
        <LearningArt />
        <div className="sidebar-features">
          <div>
            <span>
              <Icon name="spark" size={19} />
            </span>
            <p>
              <strong>Made for your journey</strong>
              <small>From your first lesson to your next big leap.</small>
            </p>
          </div>
          <div>
            <span>
              <Icon name="independent" size={19} />
            </span>
            <p>
              <strong>As unique as you are</strong>
              <small>Your goals, your interests, your pace.</small>
            </p>
          </div>
        </div>
      </div>
      <div className="sidebar-footer">
        <span className="india-flag" />
        Thoughtfully built for learners in India
      </div>
    </aside>
  )
}
function Welcome({ session, onSignOut, busy, error }) {
  return (
    <section className="welcome">
      <span className="welcome-check">
        <Icon name="check" size={32} />
      </span>
      <span className="eyebrow">YOUR LEARNING JOURNEY</span>
      <h2>
        Good to have you here,
        <br />
        <em>{session.user.first_name}.</em>
      </h2>
      <p>Your account is ready. There’s a world of possibilities ahead.</p>
      <div className="welcome-profile">
        <span className="avatar">
          {session.user.first_name.slice(0, 1).toUpperCase()}
        </span>
        <div>
          <strong>
            {session.user.first_name} {session.user.last_name}
          </strong>
          <span>
            @{session.user.username} · {session.profile.learner_type_name}
          </span>
        </div>
        <Icon name="check" size={18} />
      </div>
      <div className="summary-grid">
        <div>
          <span>Learning language</span>
          <strong>{session.preferences?.language || 'No preference'}</strong>
        </div>
        <div>
          <span>Time zone</span>
          <strong>India · IST</strong>
        </div>
        <div>
          <span>Your goals</span>
          <strong>
            {session.goals.length
              ? session.goals.map((g) => g.name).join(', ')
              : 'Room to explore'}
          </strong>
        </div>
        <div>
          <span>Your interests</span>
          <strong>
            {session.subjects.length
              ? session.subjects
                  .map((s) => `${s.name} (${s.interest_level}/5)`)
                  .join(', ')
              : 'Discover as you go'}
          </strong>
        </div>
      </div>
      <p className="email-status">
        {session.user.is_email_verified
          ? 'Email verified'
          : 'Email verification is pending.'}
      </p>
      {error && (
        <div role="alert" className="alert">
          {error}
        </div>
      )}
      <button
        className="secondary-button"
        type="button"
        disabled={busy}
        onClick={onSignOut}
      >
        {busy ? 'Signing out...' : 'Sign out'}
      </button>
    </section>
  )
}
export default function App() {
  const [mode, setMode] = useState('register')
  const [step, setStep] = useState(0)
  const [account, setAccount] = useState(emptyAccount)
  const [type, setType] = useState('SCHOOL')
  const [profiles, setProfiles] = useState({})
  const [preferences, setPreferences] = useState(defaultPreferences)
  const [login, setLogin] = useState({
    identifier: '',
    password: '',
    remember: false,
  })
  const [options, setOptions] = useState(null)
  const [optionsError, setOptionsError] = useState('')
  const [retry, setRetry] = useState(0)
  const [session, setSession] = useState(null)
  const [checkingSession, setCheckingSession] = useState(true)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [errors, setErrors] = useState({})
  const heading = useRef(null)
  const details = profiles[type] || {}

  useEffect(() => {
    const controller = new AbortController()
    setOptionsError('')
    api('/onboarding/options', { signal: controller.signal })
      .then(setOptions)
      .catch((error) => {
        if (!controller.signal.aborted) setOptionsError(error.message)
      })
    return () => controller.abort()
  }, [retry])
  useEffect(() => {
    const controller = new AbortController()
    api('/auth/me', { signal: controller.signal })
      .then(setSession)
      .catch((error) => {
        if (!controller.signal.aborted && error.status !== 401)
          setError('Unable to connect to your account. Please try again.')
      })
      .finally(() => {
        if (!controller.signal.aborted) setCheckingSession(false)
      })
    return () => controller.abort()
  }, [])
  function switchMode(next) {
    setMode(next)
    setError('')
    setErrors({})
  }
  function changeDetails(changes) {
    setProfiles((prev) => ({ ...prev, [type]: { ...prev[type], ...changes } }))
  }
  function goBack(target) {
    setStep(target)
    setError('')
    setErrors({})
    requestAnimationFrame(() => heading.current?.focus())
  }
  function validateStep() {
    if (step === 0 && account.password !== account.confirm_password) {
      setErrors({ 'account.confirm_password': 'Your passwords do not match.' })
      setError('Please confirm your password.')
      return false
    }
    if (
      step === 1 &&
      (type === 'COLLEGE' || type === 'GRADUATE') &&
      !details.field_of_study_id
    ) {
      setErrors({
        'profile.details.field_of_study_id':
          'Choose your course before continuing.',
      })
      setError('Please choose a course for your selected degree.')
      return false
    }
    return true
  }
  async function submit(event) {
    event.preventDefault()
    if (busy) return
    setError('')
    setErrors({})
    if (mode === 'register') {
      if (!validateStep()) return
      if (step < 2) {
        setStep(step + 1)
        requestAnimationFrame(() => heading.current?.focus())
        return
      }
    }
    setBusy(true)
    try {
      if (mode === 'register') {
        const { confirm_password: _confirm, ...accountData } = account
        await api('/auth/register', {
          method: 'POST',
          body: {
            account: { ...accountData, email: account.email.trim() },
            profile: { learner_type_code: type, details },
            preferences,
          },
        })
      } else await api('/auth/login', { method: 'POST', body: login })
      setSession(await api('/auth/me'))
      setAccount(emptyAccount)
      setLogin({ identifier: '', password: '', remember: false })
    } catch (error) {
      setError(error.message)
      setErrors(error.fields || {})
      const first = Object.keys(error.fields || {})[0] || ''
      if (mode === 'register') {
        if (first.startsWith('account.')) setStep(0)
        else if (first.startsWith('profile.')) setStep(1)
        else if (first.startsWith('preferences.')) setStep(2)
      }
      requestAnimationFrame(() =>
        document.querySelector('[aria-invalid="true"]')?.focus(),
      )
    } finally {
      setBusy(false)
    }
  }
  async function signOut() {
    setBusy(true)
    setError('')
    try {
      await api('/auth/logout', { method: 'POST', body: {} })
      setSession(null)
      switchMode('login')
      setStep(0)
      setProfiles({})
      setPreferences(defaultPreferences)
    } catch (error) {
      setError(error.message)
    } finally {
      setBusy(false)
    }
  }
  return (
    <div className="auth-layout">
      <Sidebar />
      <main className="main-panel">
        <header className="main-header">
          <span className="mobile-brand">
            <Brand />
          </span>
          <span className="header-prompt">
            {session
              ? 'A fresh start. Every day.'
              : mode === 'register'
                ? 'Already part of the journey?'
                : 'New to the journey?'}
            {!session && (
              <button
                type="button"
                className="text-button"
                onClick={() =>
                  switchMode(mode === 'register' ? 'login' : 'register')
                }
              >
                {mode === 'register' ? 'Sign in' : 'Create an account'}
              </button>
            )}
          </span>
        </header>
        <div className="main-content">
          {checkingSession ? (
            <div className="loading-state" role="status">
              <span className="spinner" />
              Getting your space ready...
            </div>
          ) : session ? (
            <Welcome
              session={session}
              onSignOut={signOut}
              busy={busy}
              error={error}
            />
          ) : (
            <div
              className={`form-container ${mode === 'login' ? 'login-container' : ''}`}
            >
              <div className="auth-tabs" aria-label="Account access">
                <button
                  type="button"
                  aria-current={mode === 'register' ? 'page' : undefined}
                  className={mode === 'register' ? 'active' : ''}
                  onClick={() => switchMode('register')}
                >
                  Create account
                </button>
                <button
                  type="button"
                  aria-current={mode === 'login' ? 'page' : undefined}
                  className={mode === 'login' ? 'active' : ''}
                  onClick={() => switchMode('login')}
                >
                  Sign in
                </button>
              </div>
              {mode === 'register' && (
                <nav className="stepper" aria-label="Registration progress">
                  <ol>
                    {steps.map((label, index) => (
                      <li
                        key={label}
                        className={
                          index === step
                            ? 'current'
                            : index < step
                              ? 'complete'
                              : ''
                        }
                        aria-current={index === step ? 'step' : undefined}
                      >
                        <button
                          type="button"
                          onClick={() => goBack(index)}
                          disabled={index >= step || busy}
                          aria-label={`${label}${index < step ? ', completed. Edit this step' : ''}`}
                        >
                          <span className="step-number">
                            {index < step ? (
                              <Icon name="check" size={15} />
                            ) : (
                              index + 1
                            )}
                          </span>
                          <span>{label}</span>
                        </button>
                      </li>
                    ))}
                  </ol>
                </nav>
              )}
              <div className="form-heading">
                <span className="eyebrow">
                  {mode === 'register'
                    ? `STEP ${step + 1} OF 3 · ${steps[step].toUpperCase()}`
                    : 'WELCOME BACK'}
                </span>
                <h2 ref={heading} tabIndex={-1}>
                  {mode === 'register'
                    ? copy[step][0]
                    : 'Your next chapter awaits.'}
                </h2>
                <p>
                  {mode === 'register'
                    ? copy[step][1]
                    : 'Pick up where you left off. Sign in to your learning space.'}
                </p>
              </div>
              {error && (
                <div className="alert" role="alert">
                  {error}
                </div>
              )}
              {mode === 'register' && optionsError && (
                <div className="alert" role="alert">
                  We couldn’t load the learning options. Check that the API is
                  running.{' '}
                  <button
                    type="button"
                    className="text-button"
                    onClick={() => setRetry((v) => v + 1)}
                  >
                    Try again
                  </button>
                </div>
              )}
              <form onSubmit={submit}>
                <fieldset className="form-fields" disabled={busy}>
                  {mode === 'register' ? (
                    step === 0 ? (
                      <AccountStep
                        account={account}
                        setAccount={setAccount}
                        errors={errors}
                      />
                    ) : options ? (
                      step === 1 ? (
                        <LearnerStep
                          options={options}
                          type={type}
                          setType={setType}
                          details={details}
                          change={changeDetails}
                          errors={errors}
                        />
                      ) : (
                        <PreferencesStep
                          options={options}
                          preferences={preferences}
                          setPreferences={setPreferences}
                          errors={errors}
                        />
                      )
                    ) : (
                      <p role="status">Loading your learning options...</p>
                    )
                  ) : (
                    <>
                      <Field
                        label="Email or username"
                        required
                        maxLength={254}
                        autoComplete="username"
                        autoCapitalize="none"
                        spellCheck={false}
                        placeholder="you@example.com or username"
                        value={login.identifier}
                        onChange={(e) =>
                          setLogin((prev) => ({
                            ...prev,
                            identifier: e.target.value,
                          }))
                        }
                      />
                      <PasswordField
                        required
                        maxLength={128}
                        autoComplete="current-password"
                        placeholder="Your password"
                        value={login.password}
                        onChange={(e) =>
                          setLogin((prev) => ({
                            ...prev,
                            password: e.target.value,
                          }))
                        }
                      />
                      <label className="remember-me">
                        <input
                          type="checkbox"
                          checked={login.remember}
                          onChange={(e) =>
                            setLogin((prev) => ({
                              ...prev,
                              remember: e.target.checked,
                            }))
                          }
                        />
                        Keep me signed in for 30 days
                      </label>
                    </>
                  )}
                </fieldset>
                <div className="form-actions">
                  {mode === 'register' && step > 0 && (
                    <button
                      type="button"
                      className="secondary-button"
                      disabled={busy}
                      onClick={() => goBack(step - 1)}
                    >
                      Back
                    </button>
                  )}
                  <button
                    className="primary-button"
                    type="submit"
                    disabled={
                      busy || (mode === 'register' && step > 0 && !options)
                    }
                  >
                    {busy ? (
                      <>
                        <span className="spinner" />
                        {mode === 'register'
                          ? 'Creating your account...'
                          : 'Signing in...'}
                      </>
                    ) : mode === 'login' ? (
                      'Sign in'
                    ) : step === 2 ? (
                      'Create my account'
                    ) : (
                      'Continue'
                    )}
                  </button>
                </div>
                {mode === 'register' && (
                  <div className="form-reassurance">
                    <Icon name="shield" size={16} />
                    <span>
                      {step === 2
                        ? 'Your preferences are saved securely with your account.'
                        : 'Your details stay private. Your journey stays yours.'}
                    </span>
                  </div>
                )}
              </form>
            </div>
          )}
        </div>
        <footer className="main-footer">
          <span>© {new Date().getFullYear()} AI Learning Platform</span>
          <span>Keep your curiosity alive.</span>
        </footer>
      </main>
    </div>
  )
}
