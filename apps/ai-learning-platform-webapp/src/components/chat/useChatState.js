import { useEffect, useRef, useState } from 'react'
import { api } from '../../lib/api.js'
import { streamChat } from '../../lib/chatStream.js'
import { downloadConversationMarkdown } from './conversationExport.js'
import {
  MAX_ATTACHMENTS_PER_MESSAGE,
  validateAttachmentFile,
} from './attachmentSecurity.js'
const dateLabel = (date) =>
  new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short' }).format(
    new Date(date || Date.now()),
  )
const normalizeConversation = (row) => ({
  ...row,
  pinned: Boolean(row.pinned || row.pinnedAt),
  pinnedAt: row.pinnedAt || null,
  dateLabel: dateLabel(row.updatedAt),
})
const clearConversationUrl = () => {
  const url = new URL(window.location.href)
  url.searchParams.delete('conversation')
  url.searchParams.delete('turn')
  window.history.replaceState(null, '', url)
}
export function useChatState(configuration, workspace) {
  const [conversations, setConversations] = useState([]),
    [activeId, setActiveId] = useState(null),
    [draft, setDraft] = useState(''),
    [attachments, setAttachments] = useState([]),
    [busy, setBusy] = useState(false),
    [error, setError] = useState(''),
    [contextLimit, setContextLimit] = useState(false)
  const inputRef = useRef(null),
    activeRef = useRef(null),
    loadingId = useRef(0),
    inFlight = useRef(false),
    retry = useRef(null),
    pendingRequest = useRef(null)
  useEffect(() => () => pendingRequest.current?.abort(), [])
  const activeConversation =
    conversations.find((item) => item.id === activeId) || null
  const evaluatingHomework = activeConversation?.messages.some(
    (message) =>
      message.usage?.homeworkEvaluation?.status === 'pending' ||
      message.usage?.assessmentEvaluation?.status === 'pending',
  )
  useEffect(() => {
    if (!activeId || !evaluatingHomework) return
    let live = true
    const controller = new AbortController()
    const started = Date.now()
    const check = async () => {
      if (
        !live ||
        inFlight.current ||
        document.visibilityState !== 'visible' ||
        Date.now() - started > 12 * 60000
      )
        return
      try {
        const data = await api('/assistant/conversations/' + activeId, {
          signal: AbortSignal.any([
            controller.signal,
            AbortSignal.timeout(15000),
          ]),
        })
        if (live && !inFlight.current && activeRef.current === activeId) {
          setConversations((rows) =>
            rows.map((row) =>
              row.id === activeId ? { ...row, ...data } : row,
            ),
          )
          if (
            !data.messages.some(
              (message) =>
                message.usage?.homeworkEvaluation?.status === 'pending' ||
                message.usage?.assessmentEvaluation?.status === 'pending',
            )
          ) {
            window.dispatchEvent(new Event('homework-updated'))
            window.dispatchEvent(new Event('assessments-updated'))
          }
        }
      } catch {
        /* The durable job continues; a later poll or reopening chat restores the notice. */
      }
    }
    const timer = setInterval(check, 3000)
    return () => {
      live = false
      controller.abort()
      clearInterval(timer)
    }
  }, [activeId, evaluatingHomework])
  useEffect(() => {
    let active = true
    api('/assistant/conversations')
      .then((rows) => {
        if (active && !inFlight.current && Array.isArray(rows))
          setConversations((current) => [
            ...new Map(
              [
                ...rows.map((row) => ({
                  ...normalizeConversation(row),
                  messages: [],
                })),
                ...current,
              ].map((row) => [row.id, row]),
            ).values(),
          ])
      })
      .catch((e) => {
        if (active) setError(e.message)
      })
    return () => {
      active = false
    }
  }, [])
  const focusInput = () => inputRef.current?.focus()
  const removeAttachment = (localId) => {
    setAttachments((rows) => rows.filter((item) => item.localId !== localId))
  }
  const attachFiles = async (fileList) => {
    const files = Array.from(fileList || [])
    if (!files.length) return
    setError('')
    let currentCount = attachments.length
    for (const file of files) {
      if (currentCount >= MAX_ATTACHMENTS_PER_MESSAGE) {
        setError(
          `You can attach up to ${MAX_ATTACHMENTS_PER_MESSAGE} files per message.`,
        )
        break
      }
      const checked = await validateAttachmentFile(file)
      if (!checked.ok) {
        setError(checked.error)
        continue
      }
      const localId = crypto.randomUUID()
      currentCount++
      setAttachments((rows) => [
        ...rows,
        {
          localId,
          id: null,
          name: file.name,
          size: file.size,
          status: 'uploading',
        },
      ])
      try {
        const response = await fetch('/api/assistant/attachments', {
          method: 'POST',
          credentials: 'same-origin',
          signal: AbortSignal.timeout(120000),
          headers: {
            'X-CSRF-Protection': '1',
            'Content-Type': 'application/octet-stream',
            'X-Attachment-Name': encodeURIComponent(file.name),
            'X-Attachment-Mime': checked.mime,
          },
          body: file,
        })
        const data = await response.json().catch(() => ({}))
        if (!response.ok) {
          throw new Error(
            data.message || `Unable to attach ${file.name}. Please try again.`,
          )
        }
        setAttachments((rows) =>
          rows.map((item) =>
            item.localId === localId
              ? {
                  ...item,
                  id: data.id,
                  name: data.name || file.name,
                  size: data.size ?? file.size,
                  status: 'ready',
                }
              : item,
          ),
        )
      } catch (uploadError) {
        setAttachments((rows) =>
          rows.filter((item) => item.localId !== localId),
        )
        setError(uploadError.message)
      }
    }
  }
  const startNewConversation = () => {
    if (inFlight.current) return
    loadingId.current++
    activeRef.current = null
    setActiveId(null)
    clearConversationUrl()
    setDraft('')
    setAttachments([])
    setError('')
    retry.current = null
    requestAnimationFrame(focusInput)
  }
  const selectConversation = async (id, turnId) => {
    if (inFlight.current) return
    const ticket = ++loadingId.current
    activeRef.current = id
    setActiveId(id)
    setAttachments([])
    setConversations((rows) => {
      const clean = rows.map((row) =>
        row.id === id ? row : { ...row, messages: [] },
      )
      return clean.some((row) => row.id === id)
        ? clean
        : [...clean, { id, title: 'Loading conversation...', messages: [] }]
    })
    setError('')
    try {
      const data = await api(
        '/assistant/conversations/' +
          id +
          (turnId ? '?turn=' + encodeURIComponent(turnId) : ''),
      )
      if (ticket === loadingId.current) {
        setConversations((rows) =>
          rows.map((row) =>
            row.id === id
              ? { ...row, ...normalizeConversation({ ...row, ...data }) }
              : row,
          ),
        )
        const url = new URL(window.location.href)
        url.searchParams.set('conversation', id)
        if (turnId) url.searchParams.set('turn', turnId)
        else url.searchParams.delete('turn')
        window.history.replaceState(null, '', url)
      }
    } catch (e) {
      if (ticket === loadingId.current) setError(e.message)
    }
  }
  useEffect(() => {
    const params = new URLSearchParams(window.location.search)
    const id = params.get('conversation'),
      turn = params.get('turn')
    if (id && /^[a-f0-9-]{36}$/i.test(id))
      selectConversation(
        id,
        turn && /^[a-f0-9-]{36}$/i.test(turn) ? turn : undefined,
      )
    // Read deep links once on mount; subsequent selections are handled by the history menu.
    // oxlint-disable-next-line react-hooks/exhaustive-deps
  }, [])
  const submitMessage = async (event) => {
    event?.preventDefault()
    if (attachments.some((item) => item.status === 'uploading')) {
      setError('Wait for attached files to finish uploading.')
      return
    }
    const readyAttachments = attachments.filter(
      (item) => item.status === 'ready' && item.id,
    )
    const rawDraft = draft.trim()
    const message =
      rawDraft ||
      (readyAttachments.length
        ? 'Please read and explain the attached file(s).'
        : '')
    if (!message || inFlight.current) return
    if (!configuration?.settings.model) {
      setError('Choose your provider and model using the settings icon above.')
      return
    }
    inFlight.current = true
    setBusy(true)
    setError('')
    loadingId.current++
    const attachmentIds = readyAttachments.map((item) => item.id),
      attachedSnapshot = readyAttachments.map(({ id, name, size }) => ({
        id,
        name,
        size,
      }))
    const conversationId = activeRef.current,
      workspaceSignature = JSON.stringify(workspace || null),
      attachmentSignature = attachmentIds.join(','),
      requestId =
        retry.current?.message === message &&
        retry.current?.conversationId === conversationId &&
        retry.current?.workspaceSignature === workspaceSignature &&
        retry.current?.attachmentSignature === attachmentSignature
          ? retry.current.requestId
          : crypto.randomUUID()
    const localId = conversationId || 'pending-' + requestId,
      userMessage = {
        id: requestId + '-user',
        role: 'user',
        content: message,
        ...(attachedSnapshot.length ? { attachments: attachedSnapshot } : {}),
      }
    activeRef.current = localId
    setActiveId(localId)
    setDraft('')
    setAttachments([])
    setConversations((rows) =>
      conversationId
        ? rows.map((row) =>
            row.id === conversationId
              ? { ...row, messages: [...row.messages, userMessage] }
              : row,
          )
        : [
            {
              id: localId,
              title: message.slice(0, 80),
              pinned: false,
              pinnedAt: null,
              updatedAt: new Date().toISOString(),
              dateLabel: dateLabel(),
              messages: [userMessage],
            },
            ...rows,
          ].slice(0, 50),
    )
    const controller = new AbortController()
    pendingRequest.current = controller
    const assistantId = requestId + '-assistant'
    let streamedText = '',
      updateTimer = null
    const publish = () => {
      updateTimer = null
      const streamingMessage = {
        id: assistantId,
        role: 'assistant',
        content: streamedText,
        streaming: true,
      }
      setConversations((rows) =>
        rows.map((row) => {
          if (row.id !== localId) return row
          const exists = row.messages.some((msg) => msg.id === assistantId)
          return {
            ...row,
            messages: exists
              ? row.messages.map((msg) =>
                  msg.id === assistantId ? streamingMessage : msg,
                )
              : [...row.messages, streamingMessage],
          }
        }),
      )
    }
    try {
      const result = await streamChat({
        body: {
          requestId,
          message,
          ...(conversationId ? { conversationId } : {}),
          ...(activeConversation?.focusedTurnId
            ? { anchorTurnId: activeConversation.focusedTurnId }
            : {}),
          ...(attachmentIds.length ? { attachmentIds } : {}),
          ...(workspace ? { workspace } : {}),
        },
        signal: AbortSignal.any([
          controller.signal,
          AbortSignal.timeout(660000),
        ]),
        onDelta(text) {
          const first = !streamedText
          streamedText += text
          // Show the first chunk immediately; batch subsequent Markdown work.
          if (first) publish()
          else if (updateTimer === null) updateTimer = setTimeout(publish, 50)
        },
      })
      clearTimeout(updateTimer)
      if (result.message?.usage?.teacherTaskId) window.dispatchEvent(new Event('teacher-tasks-updated'))
      const assistantMessage = {
        repliedAt: new Date().toISOString(),
        ...result.message,
      }
      setConversations((rows) =>
        rows.map((row) =>
          row.id === localId
            ? {
                ...row,
                id: result.conversationId,
                updatedAt: new Date().toISOString(),
                dateLabel: dateLabel(),
                focusedTurnId: null,
                messages: [
                  ...row.messages.filter((msg) => msg.id !== assistantId),
                  assistantMessage,
                ].slice(-100),
                compactedAt: null,
              }
            : row,
        ),
      )
      const currentUrl = new URL(window.location.href)
      currentUrl.searchParams.set('conversation', result.conversationId)
      currentUrl.searchParams.delete('turn')
      window.history.replaceState(null, '', currentUrl)
      activeRef.current = result.conversationId
      setActiveId(result.conversationId)
      retry.current = null
      window.dispatchEvent(new Event('activity-updated'))
    } catch (e) {
      clearTimeout(updateTimer)
      setError(
        e.name === 'TimeoutError' || e.name === 'AbortError'
          ? 'The response was interrupted. Please retry your message.'
          : e.message,
      )
      setContextLimit(!!e.fields?.contextLimit)
      setDraft(rawDraft)
      setAttachments(readyAttachments)
      setConversations((rows) =>
        conversationId
          ? rows.map((row) =>
              row.id === localId
                ? {
                    ...row,
                    messages: row.messages.filter(
                      (msg) =>
                        msg.id !== userMessage.id && msg.id !== assistantId,
                    ),
                  }
                : row,
            )
          : rows.filter((row) => row.id !== localId),
      )
      activeRef.current = conversationId
      setActiveId(conversationId)
      retry.current = {
        message,
        conversationId,
        workspaceSignature,
        attachmentSignature,
        requestId,
      }
    } finally {
      clearTimeout(updateTimer)
      pendingRequest.current = null
      inFlight.current = false
      setBusy(false)
    }
  }
  const compact = async () => {
    if (inFlight.current || !activeRef.current) return
    inFlight.current = true
    setBusy(true)
    setError('')
    try {
      await api('/assistant/conversations/' + activeRef.current + '/compact', {
        method: 'POST',
        body: {},
        signal: AbortSignal.timeout(660000),
      })
      setConversations((rows) =>
        rows.map((row) =>
          row.id === activeRef.current
            ? { ...row, compactedAt: new Date().toISOString() }
            : row,
        ),
      )
      setContextLimit(false)
    } catch (e) {
      setError(e.message)
    } finally {
      inFlight.current = false
      setBusy(false)
    }
  }
  const togglePinConversation = async (id) => {
    const target = conversations.find((item) => item.id === id)
    if (!target || id.startsWith('pending-')) return null
    setError('')
    try {
      const updated = await api('/assistant/conversations/' + id, {
        method: 'PATCH',
        body: { pinned: !target.pinned },
      })
      const next = normalizeConversation({ ...target, ...updated })
      setConversations((rows) =>
        rows.map((row) => (row.id === id ? { ...row, ...next } : row)),
      )
      return next
    } catch (e) {
      setError(e.message)
      throw e
    }
  }
  const renameConversation = async (id, title) => {
    const trimmed = String(title || '').replace(/\s+/g, ' ').trim()
    if (!trimmed || id.startsWith('pending-')) return null
    setError('')
    try {
      const updated = await api('/assistant/conversations/' + id, {
        method: 'PATCH',
        body: { title: trimmed },
      })
      setConversations((rows) =>
        rows.map((row) =>
          row.id === id ? { ...row, title: updated.title || trimmed } : row,
        ),
      )
      return updated
    } catch (e) {
      setError(e.message)
      throw e
    }
  }
  const exportConversation = async (id) => {
    if (!id || id.startsWith('pending-')) return null
    setError('')
    try {
      const exported = await api('/assistant/conversations/' + id + '/export')
      downloadConversationMarkdown(exported)
      return exported
    } catch (e) {
      setError(e.message)
      throw e
    }
  }
  const applyRemovedConversations = (ids) => {
    const removed = new Set(ids)
    setConversations((rows) => rows.filter((row) => !removed.has(row.id)))
    if (removed.has(activeRef.current)) {
      loadingId.current++
      activeRef.current = null
      setActiveId(null)
      clearConversationUrl()
      setDraft('')
      setAttachments([])
      setContextLimit(false)
      retry.current = null
    }
  }
  const deleteConversation = async (id) => {
    if (!id || id.startsWith('pending-') || inFlight.current) return
    setError('')
    try {
      await api('/assistant/conversations/' + id, { method: 'DELETE' })
      applyRemovedConversations([id])
    } catch (e) {
      setError(e.message)
      throw e
    }
  }
  const bulkDeleteConversations = async (ids) => {
    const cleanIds = [...new Set((ids || []).filter((id) => id && !id.startsWith('pending-')))]
    if (!cleanIds.length || inFlight.current) return
    setError('')
    try {
      const result = await api('/assistant/conversations', {
        method: 'DELETE',
        body: { ids: cleanIds },
      })
      const deleted = result?.deletedIds?.length ? result.deletedIds : cleanIds
      applyRemovedConversations(deleted)
    } catch (e) {
      setError(e.message)
      throw e
    }
  }
  return {
    compact,
    contextLimit,
    conversations,
    activeId,
    activeConversation,
    draft,
    setDraft,
    attachments,
    attachFiles,
    removeAttachment,
    inputRef,
    focusInput,
    startNewConversation,
    selectConversation,
    submitMessage,
    togglePinConversation,
    renameConversation,
    exportConversation,
    deleteConversation,
    bulkDeleteConversations,
    busy,
    error,
  }
}
