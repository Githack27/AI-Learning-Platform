import { useLayoutEffect, useRef, useState } from 'react'
import ContextUsage from './ContextUsage.jsx'
import CopyButton from './CopyButton.jsx'
import ResponseContent from './ResponseContent.jsx'
import SelectDropdown from '../ui/dropdown/SelectDropdown.jsx'
import {
  ACCEPTED_ATTACHMENT_ATTR,
  formatAttachmentSize,
} from './attachmentSecurity.js'

const MAX_COMPOSER_HEIGHT = 184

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
  return (
    <CopyButton
      text={text}
      label={isUser ? 'Copy message' : 'Copy response'}
      className={'mt-1 ' + (isUser ? 'self-start' : 'self-end')}
    />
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
  attachments = [],
  onAttachFiles,
  onRemoveAttachment,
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
  const localInputRef = useRef(null)
  const fileInputRef = useRef(null)
  const logRef = useRef(null)
  const followResponse = useRef(true)
  const previousConversation = useRef(null)
  const focusedMessage = useRef(null)
  const resolvedInputRef = inputRef || localInputRef
  const hasUploading = attachments.some((item) => item.status === 'uploading')
  const hasReadyAttachments = attachments.some(
    (item) => item.status === 'ready' && item.id,
  )

  useLayoutEffect(() => {
    const el = resolvedInputRef.current
    if (!el) return undefined

    let lastWidth = el.clientWidth
    const syncHeight = () => {
      el.style.height = 'auto'
      const nextHeight = Math.min(el.scrollHeight, MAX_COMPOSER_HEIGHT)
      el.style.height = `${nextHeight}px`
      el.style.overflowY =
        el.scrollHeight > MAX_COMPOSER_HEIGHT ? 'auto' : 'hidden'
    }

    syncHeight()
    if (typeof ResizeObserver === 'undefined') return undefined
    const observer = new ResizeObserver(() => {
      if (el.clientWidth === lastWidth) return
      lastWidth = el.clientWidth
      syncHeight()
    })
    observer.observe(el)
    return () => observer.disconnect()
  }, [draft, resolvedInputRef])

  const handleKeyDown = (event) => {
    if (event.key === 'Enter' && !event.shiftKey) {
      event.preventDefault()
      onSubmit()
    }
  }

  const hasMessages = Boolean(activeConversation?.messages.length)
  useLayoutEffect(() => {
    if (previousConversation.current !== activeConversation?.id) {
      previousConversation.current = activeConversation?.id
      followResponse.current = true
    }
    const log = logRef.current
    const focus = activeConversation?.focusedTurnId
    if (log && focus && focusedMessage.current !== focus) {
      const message = log.querySelector(
        `[data-message-id="${focus}-assistant"]`,
      )
      if (message) {
        log.scrollTop +=
          message.getBoundingClientRect().top -
          log.getBoundingClientRect().top -
          20
        focusedMessage.current = focus
        followResponse.current = false
        return
      }
    }
    if (
      log &&
      (followResponse.current ||
        activeConversation?.messages.at(-1)?.role === 'user')
    )
      log.scrollTop = log.scrollHeight
  }, [
    activeConversation?.id,
    activeConversation?.messages,
    activeConversation?.focusedTurnId,
  ])
  const settings = configuration?.settings
  const latest = activeConversation?.messages
    .filter((message) => message.role === 'assistant' && !message.streaming)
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
            ref={logRef}
            onScroll={(event) => {
              const log = event.currentTarget
              followResponse.current =
                log.scrollHeight - log.scrollTop - log.clientHeight < 80
            }}
            className="min-h-0 w-full flex-1 overflow-y-auto pb-4"
            role="log"
            aria-label="Chat messages"
            aria-busy={busy}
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
                    data-message-id={msg.id}
                    className={`flex flex-col ${
                      isUser ? 'items-end' : 'items-start'
                    }`}
                  >
                    <div
                      className={`flex min-w-0 flex-col ${
                        isUser
                          ? 'max-w-[90%] items-end'
                          : 'w-full max-w-full items-start'
                      }`}
                    >
                      <div
                        onClick={
                          !isUser && replyTime
                            ? (event) => {
                                if (
                                  event.target.closest(
                                    'a, button, summary, pre, code, table, input',
                                  )
                                )
                                  return
                                if (window.getSelection?.()?.toString()) return
                                setRevealedTimes((prev) => ({
                                  ...prev,
                                  [msg.id]: !prev[msg.id],
                                }))
                              }
                            : undefined
                        }
                        className={`w-full rounded-2xl border px-4 py-3 text-[15px] leading-relaxed break-words text-slate-900 shadow-2xs ${
                          isUser
                            ? 'rounded-br-sm border-indigo-100 bg-indigo-50/80 whitespace-pre-wrap'
                            : `rounded-bl-sm border-slate-200 bg-slate-50 ${
                                replyTime ? 'cursor-pointer' : ''
                              }`
                        }`}
                      >
                        {isUser && msg.attachments?.length > 0 && (
                          <div className="mb-2 flex flex-wrap gap-1.5">
                            {msg.attachments.map((file) => (
                              <span
                                key={file.id || file.name}
                                className="inline-flex max-w-full items-center gap-1 rounded-lg border border-indigo-200/80 bg-white/80 px-2 py-0.5 text-[11px] font-medium text-indigo-950"
                              >
                                <span className="truncate">{file.name}</span>
                                {file.size != null && (
                                  <span className="shrink-0 text-[10px] text-slate-400">
                                    {formatAttachmentSize(file.size)}
                                  </span>
                                )}
                              </span>
                            ))}
                          </div>
                        )}
                        {isUser ? (
                          msg.content
                        ) : (
                          <ResponseContent content={msg.content} />
                        )}
                        {msg.streaming && (
                          <span
                            aria-hidden="true"
                            className="mt-1 inline-block h-3 w-1 rounded-sm bg-indigo-400 motion-safe:animate-pulse"
                          />
                        )}
                        {!isUser && msg.citations?.length > 0 && (
                          <div className="mt-2 flex flex-wrap gap-2">
                            {msg.citations.map((citation) => (
                              <a
                                key={citation.number}
                                href={
                                  citation.documentId
                                    ? `/api/knowledge/documents/${citation.documentId}/file${citation.page ? `#page=${citation.page}` : ''}`
                                    : citation.url &&
                                        /^https:\/\//.test(citation.url)
                                      ? citation.url
                                      : undefined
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
                      {!msg.streaming && (
                        <CopyMessageButton text={msg.content} isUser={isUser} />
                      )}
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
              {activeConversation?.messages.some((message) => message.streaming)
                ? 'Responding…'
                : 'Preparing response…'}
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
          <div
            className="rounded-2xl border border-slate-200 bg-white shadow-[0_4px_20px_rgba(15,23,42,0.05)]"
            onDragOver={(event) => {
              if (onAttachFiles && !busy) event.preventDefault()
            }}
            onDrop={(event) => {
              if (event.dataTransfer?.files?.length && onAttachFiles && !busy) {
                event.preventDefault()
                onAttachFiles(event.dataTransfer.files)
              }
            }}
          >
            {attachments.length > 0 && (
              <div
                className="flex flex-wrap gap-2 border-b border-slate-100 px-3 pt-2.5 pb-2"
                aria-label="Attached files"
              >
                {attachments.map((item) => (
                  <span
                    key={item.localId}
                    className="inline-flex max-w-[220px] items-center gap-1.5 rounded-xl border border-slate-200 bg-slate-50 px-2.5 py-1 text-xs text-slate-700"
                  >
                    {item.status === 'uploading' && (
                      <span
                        aria-hidden="true"
                        className="inline-block size-3 shrink-0 animate-spin rounded-full border-2 border-brand border-r-transparent"
                      />
                    )}
                    <span className="truncate font-medium">{item.name}</span>
                    <span className="shrink-0 text-[10.5px] text-slate-400">
                      {formatAttachmentSize(item.size)}
                    </span>
                    <button
                      type="button"
                      onClick={() => onRemoveAttachment?.(item.localId)}
                      aria-label={`Remove ${item.name}`}
                      className="ml-0.5 grid size-4 shrink-0 place-items-center rounded-full text-slate-400 transition-colors hover:bg-slate-200/70 hover:text-slate-700"
                    >
                      ×
                    </button>
                  </span>
                ))}
              </div>
            )}
            <div className="flex min-h-[54px] items-end gap-2.5 py-2.5 pr-2.5 pl-3">
              <input
                ref={fileInputRef}
                type="file"
                multiple
                accept={ACCEPTED_ATTACHMENT_ATTR}
                className="sr-only"
                aria-label="Choose attachment files"
                disabled={busy}
                onChange={(event) => {
                  if (event.target.files?.length) {
                    onAttachFiles?.(event.target.files)
                  }
                  event.target.value = ''
                }}
              />
              <button
                type="button"
                className="mb-px grid size-8 shrink-0 place-items-center rounded-xl text-slate-500 transition-colors hover:bg-slate-100 hover:text-slate-900 disabled:opacity-50"
                disabled={busy}
                onClick={() =>
                  onAttachFiles
                    ? fileInputRef.current?.click()
                    : onFocusInput?.()
                }
                aria-label="Attach files"
                title="Attach files (PDF, DOCX, PPTX, TXT, MD, CSV, JSON — max 100 MB)"
              >
                <ComposerIcon name="plus" size={18} />
              </button>
              <textarea
                ref={resolvedInputRef}
                rows={1}
                className="max-h-[184px] min-w-0 flex-1 self-center resize-none overflow-x-hidden border-0 bg-transparent py-1 text-[15px] leading-[23px] text-slate-900 placeholder:text-slate-400 focus:outline-none focus-visible:outline-none"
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
                className="grid size-8.5 shrink-0 place-items-center rounded-full bg-brand-deep text-white shadow-xs transition-all hover:bg-[#2a2678] active:scale-95 disabled:bg-slate-200 disabled:text-slate-400 disabled:shadow-none"
                aria-label="Send message"
                disabled={
                  (!draft.trim() && !hasReadyAttachments) ||
                  hasUploading ||
                  busy ||
                  configuration?.loading
                }
              >
                <ComposerIcon name="send" size={18} />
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
