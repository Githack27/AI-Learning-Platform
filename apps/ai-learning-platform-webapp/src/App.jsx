import { useEffect, useRef, useState } from 'react'
import { api } from './lib/api.js'
import { Field, PasswordField, Icon } from './components/ui/Field.jsx'
import {
  primaryButtonClass,
  secondaryButtonClass,
  textButtonClass,
} from './components/ui/styles.js'
import AccountStep from './components/onboarding/AccountStep.jsx'
import LearnerStep from './components/onboarding/LearnerStep.jsx'
import TeacherStep from './components/teachers/TeacherStep.jsx'
import PreferencesStep from './components/onboarding/PreferencesStep.jsx'
import LearningWorkspace from './components/workspace/LearningWorkspace.jsx'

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
const teacherRegistrationPath = '/register/teacher'
const teacherSteps = ['Account details', 'Teaching profile', 'Other preferences']
const teacherCopy = [
  ['Create a teacher account', 'Enter your account details to get started.'],
  ['Tell us what you teach', 'Choose your education board and teaching subject.'],
  ['Set your preferences', 'Choose the settings you want to use in your workspace.'],
]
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

function Brand({ light = false }) {
  return (
    <a
      href="/"
      className={`inline-flex w-fit items-center gap-3 no-underline ${
        light ? 'text-white' : 'text-slate-900'
      }`}
      aria-label="AI Learning Platform home"
    >
      <span className="grid size-10 place-items-center rounded-xl bg-mint text-[#163e39] shadow-sm ring-1 ring-black/5">
        <Icon name="independent" size={21} />
      </span>
      <span className="font-display text-[1.55rem] leading-none font-semibold tracking-[-0.03em]">
        learn
        <span className={light ? 'text-mint' : 'text-brand'}>.</span>
        <small
          className={`mt-1 block font-sans text-[0.55rem] font-medium tracking-[0.2em] ${
            light ? 'text-slate-300' : 'text-slate-500'
          }`}
        >
          AI LEARNING PLATFORM
        </small>
      </span>
    </a>
  )
}

function BannerIcon({ name }) {
  const paths = {
    chat: (
      <>
        <path d="M5 6.5A2.5 2.5 0 0 1 7.5 4h9A2.5 2.5 0 0 1 19 6.5v6A2.5 2.5 0 0 1 16.5 15H10l-4 3v-3A2.5 2.5 0 0 1 5 12.5v-6Z" />
        <path d="M9 9.5h.01M12 9.5h.01M15 9.5h.01" strokeWidth="2.2" />
      </>
    ),
    progress: (
      <>
        <path d="M5 19V13M10 19V10M15 19V11M20 19V6" />
        <path d="m4 11 5.5-4.5L14 9l6-5" />
      </>
    ),
    trophy: (
      <>
        <path d="M8 4h8v5a4 4 0 0 1-8 0V4Z" />
        <path d="M8 6H5a2 2 0 0 0 0 4h3M16 6h3a2 2 0 0 1 0 4h-3M12 13v4M8 20h8" />
      </>
    ),
  }

  return (
    <svg
      width="17"
      height="17"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.75"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      {paths[name]}
    </svg>
  )
}

function Sidebar() {
  return (
    <aside className="relative hidden h-svh min-h-[680px] flex-col justify-between overflow-hidden bg-gradient-to-b from-[#09123a] via-[#0d1c54] to-[#0a1645] px-8 py-8 text-white min-[800px]:sticky min-[800px]:top-0 min-[800px]:flex lg:px-11 xl:px-14">
      <img
        src="/images/login-banner.png"
        alt=""
        aria-hidden="true"
        className="pointer-events-none absolute inset-x-0 bottom-0 h-[66%] w-full object-cover object-[78%_bottom] [mask-image:linear-gradient(to_bottom,transparent_0%,black_28%)]"
      />
      <div
        className="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_at_top_left,_rgba(10,20,62,0.78)_0%,_rgba(10,20,62,0.35)_50%,_transparent_80%)]"
        aria-hidden="true"
      />

      <div className="relative z-10">
        <Brand light />
      </div>

      <div className="relative z-10 my-auto max-w-[390px] pb-16">
        <h1 className="font-display mt-2 mb-4 text-[clamp(1.95rem,2.75vw,2.65rem)] leading-[1.18] font-semibold tracking-[-0.025em] text-white">
          Your next chapter
          <br />
          starts with{' '}
          <span className="relative inline-block">
            <span className="bg-gradient-to-r from-[#53d2ff] to-[#6366f1] bg-clip-text text-transparent">
              you.
            </span>
            <svg
              className="mt-0.5 block h-2.5 w-full text-[#38bdf8]"
              viewBox="0 0 110 12"
              fill="none"
              preserveAspectRatio="none"
              aria-hidden="true"
            >
              <path
                d="M3 8.5C32 3 74 2.5 107 6.5"
                stroke="currentColor"
                strokeWidth="3"
                strokeLinecap="round"
              />
            </svg>
          </span>
        </h1>
        <p className="m-0 max-w-[340px] text-[0.94rem] leading-relaxed text-slate-200/90">
          An AI-powered learning companion to help you learn better, achieve
          more and grow continuously.
        </p>

        <ul className="m-0 mt-7 flex list-none flex-col gap-4 p-0">
          <li className="flex items-center gap-3.5 text-sm font-medium text-slate-100">
            <span className="grid size-9 shrink-0 place-items-center rounded-full bg-indigo-400/20 text-indigo-200 ring-1 ring-indigo-300/25 backdrop-blur-xs">
              <BannerIcon name="chat" />
            </span>
            <span>Ask. Learn. Understand.</span>
          </li>
          <li className="flex items-center gap-3.5 text-sm font-medium text-slate-100">
            <span className="grid size-9 shrink-0 place-items-center rounded-full bg-indigo-400/20 text-indigo-200 ring-1 ring-indigo-300/25 backdrop-blur-xs">
              <BannerIcon name="progress" />
            </span>
            <span>Track your progress</span>
          </li>
          <li className="flex items-center gap-3.5 text-sm font-medium text-slate-100">
            <span className="grid size-9 shrink-0 place-items-center rounded-full bg-amber-300/20 text-amber-200 ring-1 ring-amber-200/25 backdrop-blur-xs">
              <BannerIcon name="trophy" />
            </span>
            <span>Achieve your goals</span>
          </li>
        </ul>
      </div>

      <div className="relative z-10 flex items-center gap-2.5 text-xs text-slate-200/85">
        <span className="inline-block h-2.5 w-3.5 rounded-[2px] bg-gradient-to-b from-[#d89762] via-[#fff] to-[#7eb69b]" />
        Thoughtfully built for learners in India
      </div>
    </aside>
  )
}

export default function App() {
  const [mode, setMode] = useState(() =>
    window.location.pathname.replace(/\/$/, '') === teacherRegistrationPath
      ? 'teacher'
      : 'login',
  )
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
  const isTeacher = mode === 'teacher'
  const registering = mode !== 'login'
  const profileKey = isTeacher ? 'TEACHER' : type
  const details = profiles[profileKey] || {}
  const registrationSteps = isTeacher ? teacherSteps : steps
  const registrationCopy = isTeacher ? teacherCopy : copy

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
    if (Object.hasOwn(changes, 'school_class_id'))
      changes = { ...changes, school_group_id: null }
    setProfiles((prev) => ({
      ...prev,
      [profileKey]: { ...prev[profileKey], ...changes },
    }))
  }
  function goBack(target) {
    setStep(target)
    setError('')
    setErrors({})
    requestAnimationFrame(() => heading.current?.focus())
  }
  function validateStep() {
    if (
      step === 1 &&
      !isTeacher &&
      type === 'SCHOOL' &&
      ['CLASS_11', 'CLASS_12'].includes(
        options.school_classes.find(
          (c) => c.id === Number(details.school_class_id),
        )?.code,
      ) &&
      !details.school_group_id
    ) {
      setErrors({
        'profile.details.school_group_id': 'Choose your subject group.',
      })
      setError('Please choose your subject group.')
      return false
    }

    if (step === 0 && account.password !== account.confirm_password) {
      setErrors({ 'account.confirm_password': 'Your passwords do not match.' })
      setError('Please confirm your password.')
      return false
    }
    if (
      step === 1 &&
      !isTeacher &&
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
    if (registering) {
      if (!validateStep()) return
      if (step < 2) {
        setStep(step + 1)
        requestAnimationFrame(() => heading.current?.focus())
        return
      }
    }
    setBusy(true)
    try {
      if (registering) {
        const { confirm_password: _confirm, ...accountData } = account
        const { subjects: _subjects, ...teacherPreferences } = preferences
        await api(isTeacher ? '/auth/register/teacher' : '/auth/register', {
          method: 'POST',
          body: {
            account: { ...accountData, email: account.email.trim() },
            profile: isTeacher
              ? { details }
              : { learner_type_code: type, details },
            preferences: isTeacher ? teacherPreferences : preferences,
          },
        })
      } else await api('/auth/login', { method: 'POST', body: login })
      setSession(await api('/auth/me'))
      if (isTeacher) {
        window.history.replaceState(null, '', '/')
        switchMode('login')
      }
      setAccount(emptyAccount)
      setLogin({ identifier: '', password: '', remember: false })
    } catch (error) {
      setError(error.message)
      setErrors(error.fields || {})
      const first = Object.keys(error.fields || {})[0] || ''
      if (registering) {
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
      if (isTeacher) window.history.replaceState(null, '', '/')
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
  if (!checkingSession && session) {
    return (
      <LearningWorkspace
        key={session.user.id}
        user={session.user}
        session={session}
        onSessionUpdate={setSession}
        onSignOut={signOut}
        busy={busy}
        error={error}
      />
    )
  }
  return (
    <div className="grid min-h-svh grid-cols-1 bg-canvas min-[800px]:grid-cols-[minmax(400px,48%)_1fr] lg:grid-cols-[minmax(480px,54%)_1fr] xl:grid-cols-[minmax(540px,56%)_1fr]">
      <Sidebar />
      <main className="flex min-w-0 flex-col bg-[radial-gradient(ellipse_at_top,_rgba(54,89,184,0.05),_transparent_60%)]">
        <header className="flex items-center justify-between border-b border-slate-200/80 bg-white px-5 py-3.5 min-[800px]:hidden">
          <Brand />
        </header>
        <div className="flex flex-1 flex-col items-center justify-center px-4 py-6 sm:px-8 min-[800px]:px-12 min-[800px]:py-10">
          {checkingSession ? (
            <div
              className="flex items-center gap-3 rounded-2xl border border-slate-200/80 bg-white px-5 py-3.5 text-sm font-medium text-slate-600 shadow-xs"
              role="status"
            >
              <span className="inline-block size-4 animate-spin rounded-full border-2 border-brand border-r-transparent" />
              Getting your space ready...
            </div>
          ) : (
            <div
              className={`w-full rounded-2xl border border-slate-200/85 bg-white p-7 shadow-[0_14px_40px_-14px_rgba(15,23,42,0.09)] sm:p-9 ${
                mode === 'login' ? 'max-w-[490px]' : 'max-w-[640px]'
              }`}
            >
              <div
                className="mb-7 grid grid-cols-2 rounded-xl border border-slate-200/70 bg-slate-100/90 p-1"
                aria-label="Account access"
              >
                {isTeacher ? (
                  <>
                    <a
                      href="/"
                      className="rounded-lg px-3 py-2 text-center text-xs font-semibold text-slate-500 hover:text-slate-800 sm:text-sm"
                    >
                      Sign in
                    </a>
                    <span
                      aria-current="page"
                      className="rounded-lg bg-white px-3 py-2 text-center text-xs font-semibold text-slate-900 shadow-xs ring-1 ring-slate-900/5 sm:text-sm"
                    >
                      Teacher registration
                    </span>
                  </>
                ) : (
                  <>
                    <button
                      type="button"
                      aria-current={mode === 'login' ? 'page' : undefined}
                      className={`rounded-lg px-3 py-2 text-xs font-semibold transition-all sm:text-sm ${
                        mode === 'login'
                          ? 'bg-white text-slate-900 shadow-xs ring-1 ring-slate-900/5'
                          : 'text-slate-500 hover:text-slate-800'
                      }`}
                      onClick={() => switchMode('login')}
                    >
                      Sign in
                    </button>
                    <button
                      type="button"
                      aria-current={mode === 'register' ? 'page' : undefined}
                      className={`rounded-lg px-3 py-2 text-xs font-semibold transition-all sm:text-sm ${
                        mode === 'register'
                          ? 'bg-white text-slate-900 shadow-xs ring-1 ring-slate-900/5'
                          : 'text-slate-500 hover:text-slate-800'
                      }`}
                      onClick={() => switchMode('register')}
                    >
                      Create account
                    </button>
                  </>
                )}
              </div>
              {registering && (
                <nav className="mb-7" aria-label="Registration progress">
                  <ol className="m-0 flex list-none items-center justify-between gap-2 p-0">
                    {registrationSteps.map((label, index) => {
                      const isCurrent = index === step
                      const isComplete = index < step
                      return (
                        <li
                          key={label}
                          className="flex flex-1 items-center last:flex-none"
                          aria-current={isCurrent ? 'step' : undefined}
                        >
                          <button
                            type="button"
                            onClick={() => goBack(index)}
                            disabled={index >= step || busy}
                            className={`flex items-center gap-2 text-left text-xs font-medium transition-colors sm:text-[13px] ${
                              isCurrent
                                ? 'font-semibold text-brand-deep'
                                : isComplete
                                  ? 'text-emerald-700 hover:text-emerald-800'
                                  : 'text-slate-400'
                            }`}
                            aria-label={`${label}${isComplete ? ', completed. Edit this step' : ''}`}
                          >
                            <span
                              className={`grid size-7 shrink-0 place-items-center rounded-full border text-xs font-semibold transition-all ${
                                isCurrent
                                  ? 'border-brand-deep bg-brand-deep text-white ring-4 ring-indigo-100'
                                  : isComplete
                                    ? 'border-emerald-200 bg-emerald-50 text-emerald-700'
                                    : 'border-slate-200 bg-slate-50 text-slate-500'
                              }`}
                            >
                              {isComplete ? (
                                <Icon name="check" size={14} />
                              ) : (
                                index + 1
                              )}
                            </span>
                            <span className="hidden whitespace-nowrap sm:inline">
                              {label}
                            </span>
                          </button>
                          {index < registrationSteps.length - 1 && (
                            <span
                              aria-hidden="true"
                              className={`mx-2 h-0.5 flex-1 rounded-full transition-colors sm:mx-3 ${
                                isComplete ? 'bg-emerald-300' : 'bg-slate-200'
                              }`}
                            />
                          )}
                        </li>
                      )
                    })}
                  </ol>
                </nav>
              )}
              <div className="mb-6">
                <span className="inline-flex items-center rounded-full bg-indigo-50 px-2.5 py-0.5 text-[11px] font-semibold tracking-wider text-brand uppercase">
                  {registering
                    ? `STEP ${step + 1} OF 3 · ${registrationSteps[step].toUpperCase()}`
                    : 'WELCOME BACK'}
                </span>
                <h2
                  ref={heading}
                  tabIndex={-1}
                  className="font-display mt-2.5 mb-1.5 text-[clamp(1.4rem,2vw,1.8rem)] leading-tight font-semibold tracking-tight text-slate-900 focus:outline-none"
                >
                  {registering
                    ? registrationCopy[step][0]
                    : 'Your next chapter awaits.'}
                </h2>
                <p className="m-0 text-sm leading-relaxed text-slate-500">
                  {registering
                    ? registrationCopy[step][1]
                    : 'Pick up where you left off. Sign in to your learning space.'}
                </p>
              </div>
              {error && (
                <div
                  className="mb-5 rounded-xl border border-rose-200 bg-rose-50/80 px-4 py-3 text-sm leading-relaxed text-rose-700"
                  role="alert"
                >
                  {error}
                </div>
              )}
              {registering && optionsError && (
                <div
                  className="mb-5 rounded-xl border border-rose-200 bg-rose-50/80 px-4 py-3 text-sm leading-relaxed text-rose-700"
                  role="alert"
                >
                  We couldn’t load the learning options. Check that the API is
                  running.{' '}
                  <button
                    type="button"
                    className={textButtonClass}
                    onClick={() => setRetry((v) => v + 1)}
                  >
                    Try again
                  </button>
                </div>
              )}
              <form onSubmit={submit}>
                <fieldset
                  className="m-0 flex min-w-0 flex-col gap-4 border-0 p-0"
                  disabled={busy}
                >
                  {registering ? (
                    step === 0 ? (
                      <AccountStep
                        account={account}
                        setAccount={setAccount}
                        errors={errors}
                      />
                    ) : options ? (
                      step === 1 ? (
                        isTeacher ? (
                          <TeacherStep
                            options={options}
                            details={details}
                            change={changeDetails}
                            errors={errors}
                          />
                        ) : (
                          <LearnerStep
                            options={options}
                            type={type}
                            setType={setType}
                            details={details}
                            change={changeDetails}
                            errors={errors}
                          />
                        )
                      ) : (
                        <PreferencesStep
                          options={options}
                          preferences={preferences}
                          setPreferences={setPreferences}
                          errors={errors}
                          showSubjectInterests={!isTeacher}
                        />
                      )
                    ) : (
                      <p className="text-sm text-slate-500" role="status">
                        Loading your learning options...
                      </p>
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
                      <label className="flex cursor-pointer items-center gap-2.5 pt-0.5 text-sm text-slate-600">
                        <input
                          type="checkbox"
                          className="size-4 rounded border-slate-300"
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
                <div className="mt-7 flex gap-3">
                  {registering && step > 0 && (
                    <button
                      type="button"
                      className={secondaryButtonClass}
                      disabled={busy}
                      onClick={() => goBack(step - 1)}
                    >
                      Back
                    </button>
                  )}
                  <button
                    className={primaryButtonClass}
                    type="submit"
                    disabled={
                      busy || (registering && step > 0 && !options)
                    }
                  >
                    {busy ? (
                      <>
                        <span className="inline-block size-4 animate-spin rounded-full border-2 border-white border-r-transparent" />
                        {registering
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
                {registering && (
                  <div className="mt-4 flex items-center justify-center gap-2 text-xs text-slate-500">
                    <span className="text-emerald-600">
                      <Icon name="shield" size={15} />
                    </span>
                    <span>
                      {step === 2
                        ? 'Your preferences are saved securely with your account.'
                        : 'Your details stay private. Your journey stays yours.'}
                    </span>
                  </div>
                )}
              </form>
              {!isTeacher && (
                <div className="mt-5 border-t border-slate-100 pt-4 text-center">
                  <a className={textButtonClass} href={teacherRegistrationPath}>
                    Register as a teacher
                  </a>
                </div>
              )}
            </div>
          )}
        </div>
        <footer className="flex flex-col items-center justify-between gap-2 px-6 py-5 text-xs text-slate-400 sm:flex-row min-[800px]:px-12">
          <span>© {new Date().getFullYear()} AI Learning Platform</span>
          <span>Keep your curiosity alive.</span>
        </footer>
      </main>
    </div>
  )
}
