import { useEffect, useRef, useState } from 'react'
import { ChallengeSession } from './ChallengeSession.jsx'
import CodeAssistant from './CodeAssistant.jsx'
import SourceEditor from './SourceEditor.jsx'
import { executeCode } from './codeClient.js'
import { CheckIcon, CopyIcon } from '../../ui/Icons.jsx'
import './code-editor.css'
import CodeConsolePane from './CodeConsolePane.jsx'
import {
  CodeSumsDropdown,
  CodeSumsSidebar,
  SelectedProblemPanel,
} from './CodeSumsMenu.jsx'
import { CODE_LANGUAGES } from './codeLanguages.js'
import { LanguageDropdown, LanguageGate } from './LanguageSelector.jsx'

const THEME_STORAGE_KEY = 'ai_learning_platform_code_theme_v1'

function readStoredTheme() {
  try {
    const stored = window.localStorage.getItem(THEME_STORAGE_KEY)
    return stored === 'light' || stored === 'dark' ? stored : 'dark'
  } catch {
    return 'dark'
  }
}

function saveThemePreference(theme) {
  try {
    window.localStorage.setItem(THEME_STORAGE_KEY, theme)
  } catch {
    /* Ignore storage errors in private browsing modes. */
  }
}

function ThemeToggleButton({ isDark, onToggle }) {
  return (
    <button
      type="button"
      onClick={onToggle}
      aria-label={isDark ? 'Switch to light theme' : 'Switch to dark theme'}
      title={isDark ? 'Switch to light theme' : 'Switch to dark theme'}
      className={`inline-flex h-8 items-center gap-1.5 rounded-lg border px-2.5 text-xs font-medium transition ${
        isDark
          ? 'border-slate-800 bg-slate-900 text-slate-200 hover:border-slate-700 hover:text-white'
          : 'border-slate-200 bg-white text-slate-700 hover:border-slate-300 hover:text-slate-900'
      }`}
    >
      {isDark ? (
        <svg
          width="13"
          height="13"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.9"
          strokeLinecap="round"
          strokeLinejoin="round"
          aria-hidden="true"
        >
          <circle cx="12" cy="12" r="4" />
          <path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4" />
        </svg>
      ) : (
        <svg
          width="13"
          height="13"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.9"
          strokeLinecap="round"
          strokeLinejoin="round"
          aria-hidden="true"
        >
          <path d="M12 3a6.5 6.5 0 0 0 9 9 9 9 0 1 1-9-9Z" />
        </svg>
      )}
      <span>{isDark ? 'White' : 'Dark'}</span>
    </button>
  )
}

export default function CodeEditorPage({
  problems = [],
  languages = CODE_LANGUAGES,
  onRun,
  userId,
  initialProblemId = '',
  pending,
  onJudged,
  challengeNotice,
}) {
  const editorRef = useRef(null)
  const activeRequest = useRef(null)
  const requestVersion = useRef(0)
  const [theme, setTheme] = useState(readStoredTheme)
  const [selectedProblemId, setSelectedProblemId] = useState(initialProblemId)
  const draftKey = (id, lang) =>
    'coding-draft:' + userId + ':' + (id || 'scratch') + ':' + lang
  function readDraft(id, lang) {
    try {
      return sessionStorage.getItem(draftKey(id, lang)) || ''
    } catch {
      return ''
    }
  }
  const [language, setLanguage] = useState(() =>
    readDraft(initialProblemId, 'language'),
  )
  const [code, setCode] = useState(() => readDraft(initialProblemId, language))
  const sourceKey = draftKey(selectedProblemId, language)
  const languageKey = draftKey(selectedProblemId, 'language')
  useEffect(() => {
    if (!language) return
    function save() {
      try {
        sessionStorage.setItem(sourceKey, code)
        sessionStorage.setItem(languageKey, language)
      } catch {
        /* Storage may be disabled. */
      }
    }
    const timer = setTimeout(save, 300)
    window.addEventListener('pagehide', save)
    return () => {
      clearTimeout(timer)
      window.removeEventListener('pagehide', save)
    }
  }, [code, language, sourceKey, languageKey])
  function flushDraft() {
    if (language)
      try {
        sessionStorage.setItem(sourceKey, code)
        sessionStorage.setItem(languageKey, language)
      } catch {
        /* Keep the in-memory draft. */
      }
  }
  const [output, setOutput] = useState(null)
  const [running, setRunning] = useState(false)
  const [checking, setChecking] = useState(false)
  const [stdin, setStdin] = useState('')
  const [diagnostics, setDiagnostics] = useState([])
  useEffect(() => () => activeRequest.current?.abort(), [])
  const [copied, setCopied] = useState(false)
  const [cursor, setCursor] = useState({ line: 1, column: 1 })

  const isDark = theme === 'dark'
  const selectedProblem =
    problems.find((item) => item.id === selectedProblemId) ?? null
  const availableLanguages = selectedProblemId
    ? languages.filter((l) => !['xml', 'css', 'json'].includes(l.id))
    : languages
  const lines = code.split('\n')

  function toggleTheme() {
    const next = isDark ? 'light' : 'dark'
    setTheme(next)
    saveThemePreference(next)
  }

  function handleSelectLanguage(langId) {
    invalidateResult()
    flushDraft()
    setCode(
      readDraft(selectedProblemId, langId) || (!selectedProblemId ? code : ''),
    )
    setLanguage(langId)
    requestAnimationFrame(() => editorRef.current?.focus())
  }

  function handleSelectProblem(problemId) {
    invalidateResult()
    flushDraft()
    setSelectedProblemId(problemId)
    const saved = readDraft(problemId, 'language')
    const initial = saved || language
    const nextLanguage =
      problemId && ['xml', 'css', 'json'].includes(initial) ? '' : initial
    setLanguage(nextLanguage)
    setCode(readDraft(problemId, nextLanguage))
    setCursor({ line: 1, column: 1 })
  }

  function invalidateResult() {
    activeRequest.current?.abort()
    requestVersion.current++
    setRunning(false)
    setChecking(false)
    setOutput(null)
    setDiagnostics([])
  }
  function handleCodeChange(value) {
    invalidateResult()
    setCode(value)
  }
  async function handleCopy() {
    if (!code) return
    try {
      await navigator.clipboard.writeText(code)
      setCopied(true)
      setTimeout(() => setCopied(false), 1600)
    } catch {
      /* Clipboard unavailable in restricted context. */
    }
  }

  async function handleExecute(action) {
    if (!language || !code.trim() || running || checking) return
    const version = ++requestVersion.current,
      controller = new AbortController()
    activeRequest.current = controller
    setRunning(action === 'run')
    setChecking(action === 'check')
    setOutput(null)
    try {
      const payload = { code, language, stdin, action }
      const result = await (onRun
        ? onRun({
            ...payload,
            problemId: selectedProblem?.id,
            signal: controller.signal,
          })
        : executeCode(payload, controller.signal))
      if (version === requestVersion.current && result) {
        setOutput(result)
        setDiagnostics(result.diagnostics || [])
      }
    } catch (failure) {
      if (version === requestVersion.current && !controller.signal.aborted)
        setOutput({ error: failure?.message })
    } finally {
      if (version === requestVersion.current) {
        activeRequest.current = null
        setRunning(false)
        setChecking(false)
      }
    }
  }

  return (
    <div
      className={`@container flex min-h-full w-full flex-1 flex-col ${
        isDark
          ? 'code-studio-dark bg-[#181818] text-slate-100'
          : 'code-studio-light bg-white text-slate-900'
      }`}
    >
      <header
        className={`relative flex flex-wrap items-center justify-between gap-2.5 border-b px-4 py-2.5 sm:px-5 ${
          isDark
            ? 'border-slate-800/90 bg-[#181818]'
            : 'border-slate-200 bg-slate-50/70'
        }`}
      >
        <div className="flex min-w-0 items-center gap-2.5">
          <span
            className={`grid size-7 shrink-0 place-items-center rounded-md ring-1 ${
              isDark
                ? 'bg-slate-800 text-slate-200 ring-slate-700/80'
                : 'bg-slate-900 text-white ring-slate-900/10'
            }`}
          >
            <svg
              width="14"
              height="14"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
              aria-hidden="true"
            >
              <path d="m8 8-4 4 4 4" />
              <path d="m16 8 4 4-4 4" />
              <path d="m13.5 6-3 12" />
            </svg>
          </span>
          <h1
            className={`font-display text-sm font-semibold tracking-tight ${
              isDark ? 'text-white' : 'text-slate-900'
            }`}
          >
            Code Studio
          </h1>

          <CodeSumsDropdown
            problems={problems}
            selectedId={selectedProblemId}
            isDark={isDark}
            onSelectProblem={handleSelectProblem}
          />
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <LanguageDropdown
            languages={availableLanguages}
            value={language}
            isDark={isDark}
            onChange={handleSelectLanguage}
          />

          <ThemeToggleButton isDark={isDark} onToggle={toggleTheme} />

          {code.length > 0 && (
            <>
              <button
                type="button"
                onClick={handleCopy}
                aria-label={copied ? 'Copied code' : 'Copy code'}
                className={`inline-flex h-8 items-center gap-1.5 rounded-lg border px-2.5 text-xs font-medium transition ${
                  isDark
                    ? 'border-slate-800 bg-slate-900 text-slate-300 hover:border-slate-700 hover:text-white'
                    : 'border-slate-200 bg-white text-slate-700 hover:border-slate-300 hover:text-slate-900'
                }`}
              >
                {copied ? <CheckIcon size={13} /> : <CopyIcon size={13} />}
                <span>{copied ? 'Copied' : 'Copy'}</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  invalidateResult()
                  setCode('')
                  setOutput(null)
                  setCursor({ line: 1, column: 1 })
                }}
                className={`inline-flex h-8 items-center rounded-lg border px-2.5 text-xs font-medium transition ${
                  isDark
                    ? 'border-slate-800 bg-slate-900 text-slate-400 hover:border-slate-700 hover:text-white'
                    : 'border-slate-200 bg-white text-slate-600 hover:border-slate-300 hover:text-slate-900'
                }`}
              >
                Clear
              </button>
            </>
          )}

          <CodeAssistant
            key={selectedProblemId}
            problem={selectedProblem}
            language={language}
            code={code}
            isDark={isDark}
          />
          <button
            type="button"
            disabled={
              !language ||
              !code.trim() ||
              running ||
              checking ||
              (selectedProblemId && language === 'sql')
            }
            onClick={() => handleExecute('check')}
            className={`inline-flex h-8 items-center rounded-lg border px-3 text-xs font-semibold disabled:opacity-40 ${isDark ? 'border-slate-700 text-slate-200' : 'border-slate-200 text-slate-700'}`}
          >
            {checking ? 'Checking...' : 'Check'}
          </button>
          {!selectedProblemId && (
            <button
              type="button"
              disabled={!language || !code.trim() || running || checking}
              onClick={() => handleExecute('run')}
              className={`inline-flex h-8 items-center gap-1.5 rounded-lg px-3.5 text-xs font-semibold transition ${
                isDark
                  ? 'bg-white text-slate-950 hover:bg-slate-200 disabled:bg-slate-800 disabled:text-slate-500'
                  : 'bg-slate-900 text-white hover:bg-slate-800 disabled:bg-slate-200 disabled:text-slate-400'
              }`}
            >
              <svg
                width="12"
                height="12"
                viewBox="0 0 24 24"
                fill="currentColor"
                aria-hidden="true"
              >
                <path d="M6 4.5 20 12 6 19.5V4.5Z" />
              </svg>
              <span>
                {running
                  ? 'Running'
                  : ['xml', 'css'].includes(language)
                    ? 'Validate'
                    : 'Run'}
              </span>
            </button>
          )}
        </div>
      </header>

      <div className="flex min-h-0 flex-1">
        <CodeSumsSidebar
          problems={problems}
          selectedId={selectedProblemId}
          isDark={isDark}
          onSelectProblem={handleSelectProblem}
        />

        <div className="flex min-w-0 flex-1 flex-col">
          <SelectedProblemPanel
            problem={selectedProblem}
            language={language}
            isDark={isDark}
            onClearSelection={() => handleSelectProblem('')}
          />

          {challengeNotice && (
            <p role="status" className="px-4 py-2 text-xs">
              {challengeNotice}
            </p>
          )}
          {selectedProblemId && !selectedProblem && !challengeNotice && (
            <button
              className="p-3 text-sm"
              onClick={() => handleSelectProblem('')}
            >
              This challenge has closed. Return to scratchpad.
            </button>
          )}
          {selectedProblem && (
            <ChallengeSession
              key={selectedProblem.id}
              problem={selectedProblem}
              code={code}
              language={language}
              pending={pending}
              onJudged={onJudged}
            />
          )}
          <div className="grid min-h-0 flex-1 grid-cols-1 @3xl:grid-cols-[minmax(0,1.45fr)_minmax(260px,0.85fr)]">
            {!language ? (
              <LanguageGate
                languages={availableLanguages}
                isDark={isDark}
                onSelect={handleSelectLanguage}
              />
            ) : (
              <SourceEditor
                value={code}
                language={language}
                isDark={isDark}
                onChange={handleCodeChange}
                onCursor={setCursor}
                diagnostics={diagnostics}
                onReady={(editor) => {
                  editorRef.current = editor
                }}
              />
            )}

            <CodeConsolePane
              output={output}
              running={running}
              checking={checking}
              showInput={!selectedProblemId}
              stdin={stdin}
              onStdinChange={(value) => {
                invalidateResult()
                setStdin(value)
              }}
              onNavigateDiagnostic={(item) =>
                editorRef.current?.focusLine(item.line, item.column)
              }
              isDark={isDark}
              onClearOutput={() => setOutput(null)}
            />
          </div>
        </div>
      </div>

      <footer
        className={`flex items-center justify-between border-t px-4 py-1.5 font-mono text-[11px] ${
          isDark
            ? 'border-slate-800/90 bg-[#181818] text-slate-500'
            : 'border-slate-200 bg-slate-50/70 text-slate-500'
        }`}
      >
        <span>
          Ln {cursor.line}, Col {cursor.column}
        </span>
        <span className="tabular-nums">
          {language ? `${language} · ` : ''}
          {lines.length} {lines.length === 1 ? 'line' : 'lines'} · {code.length}{' '}
          chars
        </span>
      </footer>
    </div>
  )
}
