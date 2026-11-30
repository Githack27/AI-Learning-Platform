import { useEffect, useRef, useState } from 'react'
import ContextUsage from './ContextUsage.jsx'
import { CheckIcon, CopyIcon } from '../ui/Icons.jsx'
import SelectDropdown from '../ui/SelectDropdown.jsx'

function formatReplyTime(value, todayKey) {
  if (!value) return ''
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return ''
  const sameDay = date.toDateString() === todayKey
  return new Intl.DateTimeFormat(undefined, {
    ...(sameDay ? {} : { day: 'numeric', month: 'short' }),
    hour: 'numeric',
    minute: '2-digit',
  }).format(date)
}

function CopyMessageButton({ text, isUser }) {
  const [copied, setCopied] = useState(false)
  const timerRef = useRef(null)

  useEffect(() => () => clearTimeout(timerRef.current), [])

  const copy = async () => {
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(text)
      } else {
        const area = document.createElement('textarea')
        area.value = text
        area.style.position = 'fixed'
        area.style.opacity = '0'
        document.body.appendChild(area)
        area.select()
        document.execCommand('copy')
        document.body.removeChild(area)
      }
    } catch {
      return
    }
    setCopied(true)
    clearTimeout(timerRef.current)
    timerRef.current = setTimeout(() => setCopied(false), 1800)
  }

  const label = isUser ? 'Copy message' : 'Copy response'

  return (
    <button
      type="button"
      onClick={copy}
      aria-label={copied ? 'Copied' : label}
      title={copied ? 'Copied' : label}
      className={`mt-1 grid size-6 place-items-center rounded-md text-slate-400 transition-colors hover:bg-slate-100 hover:text-slate-700 ${
        isUser ? 'self-start' : 'self-end'
      }`}
    >
      {copied ? (
        <CheckIcon className="h-3.5 w-3.5 text-emerald-600" />
      ) : (
        <CopyIcon className="h-3.5 w-3.5" />
      )}
    </button>
  )
}
function ComposerIcon({ name, size = 16 }) {
  const paths = {
    plus: (
      <>
        <path d="M12 6v12" />
        <path d="M6 12h12" />
      </>
    ),
    send: (
      <>
        <path d="M12 18V6" />
        <path d="m7 11 5-5 5 5" />
      </>
    ),
  }

  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.65"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      {paths[name]}
    </svg>
  )
}

/**
 * Main chat conversation pane with centered prompt composer in the empty state
 * and scrollable message log once a conversation is active.
 */
export default function ChatAssistant({
  activeConversation,
  draft,
  onDraftChange,
  onSubmit,
  inputRef,
  onFocusInput,
  configuration,
  onCompact,
  contextLimit = false,
  busy = false,
  error = '',
}) {
  const [revealedTimes, setRevealedTimes] = useState({})
  const [todayKey] = useState(() => new Date().toDateString())

  const handleKeyDown = (event) => {
    if (event.key === 'Enter' && !event.shiftKey) {
      event.preventDefault()
      onSubmit()
    }
  }

  const hasMessages = Boolean(activeConversation?.messages.length)
  const settings = configuration?.settings
  const latest = activeConversation?.messages
    .filter((message) => message.role === 'assistant')
    .at(-1)
  const usage = activeConversation?.compactedAt ? null : latest?.usage
  const selectedMatches =
    latest?.provider === settings?.provider &&
    (latest?.requestedModel || latest?.model) === settings?.model
  const options = (settings?.connections || []).flatMap((connection) =>
    connection.models.map((model) => ({
      value: JSON.stringify([connection.provider, model.id]),
      label: (selectedMatches &&
      connection.provider === settings.provider &&
      model.id === settings.model
        ? latest.model
        : model.name
      )
        .split('/')
        .at(-1),
    })),
  )
  const switchModel = async (value) => {
    const [provider, model] = JSON.parse(value)
    try {
      await configuration.update('/assistant/model', {
        method: 'PATCH',
        body: { provider, model, version: settings.version },
      })
    } catch {
      /* Displayed by configuration.error below. */
    }
  }

  return (
    <div className="flex min-h-0 w-full flex-1 flex-col bg-white">
      <div
        className={`flex min-h-0 flex-1 flex-col px-5 pt-5 pb-6 sm:px-7 ${
          hasMessages ? '' : 'items-center justify-center'
        }`}
      >
        {hasMessages && (
          <div
            className="min-h-0 w-full flex-1 overflow-y-auto pb-4"
            role="log"
            aria-label="Chat messages"
          >
            <div className="mx-auto flex w-full max-w-[660px] flex-col gap-3">
              {activeConversation.messages.map((msg) => {
                const isUser = msg.role === 'user'
                const replyTime = !isUser
                  ? formatReplyTime(msg.repliedAt, todayKey)
                  : ''
                const timeVisible =
                  !isUser && !!revealedTimes[msg.id] && !!replyTime

                return (
                  <div
                    key={msg.id}
                    className={`flex flex-col ${
                      isUser ? 'items-end' : 'items-start'
                    }`}
                  >
                    <div
                      className={`flex max-w-[90%] flex-col ${
                        isUser ? 'items-end' : 'items-start'
                      }`}
                    >
                      <div
                        onClick={
                          !isUser && replyTime
                            ? (event) => {
                                if (event.target.closest('a, button')) return
                                if (window.getSelection?.()?.toString()) return
                                setRevealedTimes((prev) => ({
                                  ...prev,
                                  [msg.id]: !prev[msg.id],
                                }))
                              }
                            : undefined
                        }
                        className={`w-full rounded-2xl border px-4 py-2.5 text-sm leading-relaxed break-words whitespace-pre-wrap text-slate-900 shadow-2xs ${
                          isUser
                            ? 'rounded-br-sm border-indigo-100 bg-indigo-50/80'
                            : `rounded-bl-sm border-slate-200 bg-slate-50 ${
                                replyTime ? 'cursor-pointer' : ''
                              }`
                        }`}
                      >
                        {msg.content}
                        {!isUser && msg.citations?.length > 0 && (
                          <div className="mt-2 flex flex-wrap gap-2">
                            {msg.citations.map((citation) => (
                              <a
                                key={citation.number}
                                href={
                                  citation.url &&
                                  /^https:\/\//.test(citation.url)
                                    ? citation.url
                                    : `/api/knowledge/documents/${citation.documentId}/file`
                                }
                                target="_blank"
                                rel="noopener noreferrer"
                                className="text-xs text-brand underline"
                              >
                                [{citation.number}] {citation.title}
                                {citation.page ? ' · p. ' + citation.page : ''}
                              </a>
                            ))}
                          </div>
                        )}
                        {timeVisible && (
                          <div className="mt-2 text-[10.5px] text-slate-400">
                            {replyTime}
                          </div>
                        )}
                      </div>
                      <CopyMessageButton text={msg.content} isUser={isUser} />
                    </div>
                  </div>
                )
              })}
            </div>
          </div>
        )}

        <form
          className="mx-auto w-full max-w-[660px] shrink-0"
          onSubmit={onSubmit}
        >
          {busy && (
            <p role="status" className="mb-3 text-xs text-slate-500">
              Thinking with your selected model·
            </p>
          )}
          {(error || configuration?.error) && (
            <p
              role="alert"
              className="mb-3 rounded-xl bg-rose-50 p-3 text-xs text-rose-700"
            >
              {error || configuration.error}
            </p>
          )}
          <div className="rounded-2xl border border-slate-200 bg-white shadow-[0_4px_20px_rgba(15,23,42,0.05)] focus-within:border-brand/60 focus-within:ring-4 focus-within:ring-brand/10">
            <div className="flex min-h-[54px] items-center gap-2.5 py-2 pr-2.5 pl-3">
              <button
                type="button"
                className="grid size-7.5 shrink-0 place-items-center rounded-xl text-slate-500 transition-colors hover:bg-slate-100 hover:text-slate-900"
                onClick={onFocusInput}
                aria-label="Add to prompt"
                title="Add to prompt"
              >
                <ComposerIcon name="plus" size={15} />
              </button>
              <textarea
                ref={inputRef}
                rows={1}
                className="max-h-36 min-w-0 flex-1 resize-none border-0 bg-transparent py-1 text-sm leading-relaxed text-slate-900 placeholder:text-slate-400 focus:outline-none"
                aria-label="Message assistant"
                placeholder="Ask about anything..."
                value={draft}
                maxLength={8000}
                disabled={busy}
                onChange={(e) => onDraftChange(e.target.value)}
                onKeyDown={handleKeyDown}
              />
              <button
                type="submit"
                className="grid size-8 shrink-0 place-items-center rounded-full bg-brand-deep text-white shadow-xs transition-all hover:bg-[#2a2678] active:scale-95 disabled:bg-slate-200 disabled:text-slate-400 disabled:shadow-none"
                aria-label="Send message"
                disabled={!draft.trim() || busy || configuration?.loading}
              >
                <ComposerIcon name="send" size={16} />
              </button>
            </div>
          </div>
          {(contextLimit ||
            (usage?.contextWindow &&
              usage.totalTokens >= usage.contextWindow * 0.9)) && (
            <div
              role="status"
              className="mt-3 flex items-center justify-between gap-3 rounded-lg bg-amber-50 p-3 text-xs text-amber-900"
            >
              <span>
                {contextLimit
                  ? 'Context limit reached.'
                  : 'Context is nearly full.'}{' '}
                Compact to continue in this chat.
              </span>
              <button
                type="button"
                disabled={busy}
                onClick={onCompact}
                className="rounded-lg bg-white px-3 py-1.5 font-semibold shadow-sm disabled:opacity-50"
              >
                Compact
              </button>
            </div>
          )}
          <div className="relative mt-2 flex items-center justify-between gap-3 px-2 text-xs text-[#514e86]">
            <ContextUsage
              usage={selectedMatches ? usage : null}
              compacted={!!activeConversation?.compactedAt}
              contextLimit={contextLimit}
              onCompact={activeConversation ? onCompact : null}
              busy={busy}
            />
            {options.length ? (
              <div className="min-w-0 max-w-[70%] text-xs">
                <SelectDropdown
                  aria-label="Chat model"
                  compact
                  bare
                  required
                  menuMinWidth={300}
                  menuAlign="end"
                  options={options}
                  value={
                    settings?.model
                      ? JSON.stringify([settings.provider, settings.model])
                      : null
                  }
                  onChange={switchModel}
                  allowSearch
                  disabled={busy || configuration?.busy}
                  placeholder="Choose a model"
                />
              </div>
            ) : (
              <span className="text-[11px] text-slate-400">
                Choose a model in Settings
              </span>
            )}
          </div>
        </form>
      </div>
    </div>
  )
}
