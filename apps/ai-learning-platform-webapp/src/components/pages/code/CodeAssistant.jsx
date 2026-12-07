import { useEffect, useId, useRef, useState } from 'react'
import { api } from '../../../lib/api.js'

export default function CodeAssistant({ problem, code, language, isDark }) {
  const panelId = useId()
  const trigger = useRef(null)
  const composer = useRef(null)
  const transcript = useRef(null)
  const activeRequest = useRef(null)
  const [open, setOpen] = useState(false)
  const [draft, setDraft] = useState('')
  const [turns, setTurns] = useState([])
  const [pendingQuestion, setPendingQuestion] = useState('')
  const [error, setError] = useState('')

  useEffect(() => () => activeRequest.current?.abort(), [])
  useEffect(() => {
    if (open) composer.current?.focus({ preventScroll: true })
  }, [open])
  useEffect(() => {
    const log = transcript.current
    if (open && log) log.scrollTop = log.scrollHeight
  }, [open, turns, pendingQuestion])

  function close() {
    setOpen(false)
    trigger.current?.focus({ preventScroll: true })
  }

  async function send(event) {
    event.preventDefault()
    const question = draft.trim()
    if (!question || activeRequest.current) return

    const request = new AbortController()
    activeRequest.current = request
    setPendingQuestion(question)
    setError('')
    setDraft('')
    composer.current?.focus({ preventScroll: true })
    try {
      const { reply } = await api('/coding/hint', {
        method: 'POST',
        body: {
          challengeId: problem?.id ?? null,
          language: language || null,
          code: code.slice(0, 3500),
          question,
          history: turns.slice(-2),
        },
        signal: AbortSignal.any([request.signal, AbortSignal.timeout(130000)]),
      })
      if (request.signal.aborted) return
      if (typeof reply !== 'string' || !reply.trim()) {
        throw Error('The assistant returned an empty reply. Try sending your question again.')
      }
      setTurns((previous) => [...previous, { question, reply }])
    } catch (failure) {
      if (!request.signal.aborted) {
        setError(failure.message)
        setDraft(question)
      }
    } finally {
      activeRequest.current = null
      if (!request.signal.aborted) setPendingQuestion('')
    }
  }

  const buttonTone = isDark
    ? 'border-slate-700 text-slate-200 hover:bg-slate-800'
    : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-100'
  const questionTone = isDark
    ? 'bg-indigo-950 text-indigo-100'
    : 'bg-indigo-50 text-indigo-950'
  const visibleTurns = pendingQuestion
    ? [...turns, { question: pendingQuestion }]
    : turns

  return (
    <>
      <button
        ref={trigger}
        type="button"
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-controls={open ? panelId : undefined}
        onClick={() => (open ? close() : setOpen(true))}
        className={`inline-flex h-8 items-center rounded-lg border px-3 text-xs font-semibold ${buttonTone}`}
      >
        Ask assistant
      </button>

      {open && (
        <section
          id={panelId}
          role="dialog"
          aria-labelledby={`${panelId}-title`}
          onKeyDown={(event) => {
            if (event.key === 'Escape' && !event.nativeEvent.isComposing) close()
          }}
          className={`absolute inset-x-3 top-[calc(100%+0.5rem)] z-40 ml-auto flex max-h-[min(26rem,65dvh)] max-w-sm flex-col overflow-hidden rounded-xl border text-xs shadow-xl ${
            isDark ? 'border-slate-700 bg-slate-900' : 'border-slate-200 bg-white'
          }`}
        >
          <div className="flex shrink-0 items-center justify-between border-b border-slate-400/25 px-3 py-2">
            <h2 id={`${panelId}-title`} className="text-sm font-semibold">
              Code Studio assistant
            </h2>
            <button
              type="button"
              onClick={close}
              className={`rounded-md border px-2 py-1 font-medium ${buttonTone}`}
            >
              Close
            </button>
          </div>

          <div
            ref={transcript}
            role="log"
            aria-label="Conversation"
            className="min-h-0 flex-1 space-y-3 overflow-y-auto border-slate-400/25 px-3 leading-relaxed not-empty:border-b not-empty:py-3"
          >
            {visibleTurns.map(({ question, reply }, index) => (
              <div key={index} className="space-y-2">
                <p className={`ml-auto w-fit max-w-[90%] rounded-lg px-3 py-2 wrap-anywhere whitespace-pre-wrap ${questionTone}`}>
                  <span className="sr-only">You: </span>
                  {question}
                </p>
                {reply ? (
                  <p className="mr-auto w-fit max-w-[95%] rounded-lg bg-slate-400/10 px-3 py-2 wrap-anywhere whitespace-pre-wrap">
                    <span className="sr-only">Assistant: </span>
                    {reply}
                  </p>
                ) : (
                  <p role="status">Thinking…</p>
                )}
              </div>
            ))}
          </div>

          <form className="shrink-0 space-y-2 p-3" onSubmit={send}>
            {error && (
              <p role="alert" className={isDark ? 'text-rose-300' : 'text-rose-700'}>
                {error}
              </p>
            )}
            <div className="flex items-end gap-2">
              <textarea
                ref={composer}
                aria-label="Your question"
                placeholder="Ask a question…"
                rows={2}
                maxLength={1000}
                readOnly={!!pendingQuestion}
                value={draft}
                onChange={(event) => setDraft(event.target.value)}
                onKeyDown={(event) => {
                  if (
                    event.key === 'Enter' &&
                    !event.shiftKey &&
                    !event.nativeEvent.isComposing
                  ) {
                    event.preventDefault()
                    event.currentTarget.form?.requestSubmit()
                  }
                }}
                className={`min-w-0 flex-1 resize-none rounded-lg border px-2.5 py-2 text-sm focus-visible:outline-2 focus-visible:outline-indigo-500 ${
                  isDark ? 'border-slate-700 bg-slate-950' : 'border-slate-200 bg-slate-50'
                }`}
              />
              <button
                type="submit"
                disabled={!!pendingQuestion || !draft.trim()}
                className="rounded-lg bg-indigo-600 px-3 py-2 font-semibold text-white hover:bg-indigo-500 disabled:opacity-50"
              >
                Send
              </button>
            </div>
          </form>
        </section>
      )}
    </>
  )
}
