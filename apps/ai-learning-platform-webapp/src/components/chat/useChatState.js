import { useEffect, useRef, useState } from 'react'
import { api } from '../../lib/api.js'
const dateLabel = (date) =>
  new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short' }).format(
    new Date(date || Date.now()),
  )
export function useChatState(configuration) {
  const [conversations, setConversations] = useState([]),
    [activeId, setActiveId] = useState(null),
    [draft, setDraft] = useState(''),
    [busy, setBusy] = useState(false),
    [error, setError] = useState(''),
    [contextLimit, setContextLimit] = useState(false)
  const inputRef = useRef(null),
    activeRef = useRef(null),
    loadingId = useRef(0),
    inFlight = useRef(false),
    retry = useRef(null)
  const activeConversation =
    conversations.find((item) => item.id === activeId) || null
  useEffect(() => {
    let active = true
    api('/assistant/conversations')
      .then((rows) => {
        if (
          active &&
          !inFlight.current &&
          !activeRef.current &&
          Array.isArray(rows)
        )
          setConversations(
            rows.map((row) => ({
              ...row,
              dateLabel: dateLabel(row.updatedAt),
              messages: [],
            })),
          )
      })
      .catch((e) => {
        if (active) setError(e.message)
      })
    return () => {
      active = false
    }
  }, [])
  const focusInput = () => inputRef.current?.focus()
  const startNewConversation = () => {
    if (inFlight.current) return
    loadingId.current++
    activeRef.current = null
    setActiveId(null)
    setDraft('')
    setError('')
    retry.current = null
    requestAnimationFrame(focusInput)
  }
  const selectConversation = async (id) => {
    if (inFlight.current) return
    const ticket = ++loadingId.current
    activeRef.current = id
    setActiveId(id)
    setConversations((rows) =>
      rows.map((row) => (row.id === id ? row : { ...row, messages: [] })),
    )
    setError('')
    try {
      const data = await api('/assistant/conversations/' + id)
      if (ticket === loadingId.current)
        setConversations((rows) =>
          rows.map((row) => (row.id === id ? { ...row, ...data } : row)),
        )
    } catch (e) {
      if (ticket === loadingId.current) setError(e.message)
    }
  }
  const submitMessage = async (event) => {
    event?.preventDefault()
    const message = draft.trim()
    if (!message || inFlight.current) return
    if (!configuration?.settings.model) {
      setError('Choose your provider and model using the settings icon above.')
      return
    }
    inFlight.current = true
    setBusy(true)
    setError('')
    loadingId.current++
    const conversationId = activeRef.current,
      requestId =
        retry.current?.message === message &&
        retry.current?.conversationId === conversationId
          ? retry.current.requestId
          : crypto.randomUUID()
    const localId = conversationId || 'pending-' + requestId,
      userMessage = { id: requestId + '-user', role: 'user', content: message }
    activeRef.current = localId
    setActiveId(localId)
    setDraft('')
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
              dateLabel: dateLabel(),
              messages: [userMessage],
            },
            ...rows,
          ].slice(0, 50),
    )
    try {
      const result = await api('/assistant/chat', {
        method: 'POST',
        body: {
          requestId,
          message,
          ...(conversationId ? { conversationId } : {}),
        },
        signal: AbortSignal.timeout(115000),
      })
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
                messages: [...row.messages, assistantMessage].slice(-100),
                compactedAt: null,
              }
            : row,
        ),
      )
      activeRef.current = result.conversationId
      setActiveId(result.conversationId)
      retry.current = null
    } catch (e) {
      setError(e.message)
      setContextLimit(!!e.fields?.contextLimit)
      setDraft(message)
      setConversations((rows) =>
        conversationId
          ? rows.map((row) =>
              row.id === localId
                ? {
                    ...row,
                    messages: row.messages.filter(
                      (msg) => msg.id !== userMessage.id,
                    ),
                  }
                : row,
            )
          : rows.filter((row) => row.id !== localId),
      )
      activeRef.current = conversationId
      setActiveId(conversationId)
      retry.current = { message, conversationId, requestId }
    } finally {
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
        signal: AbortSignal.timeout(115000),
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
  return {
    compact,
    contextLimit,
    conversations,
    activeId,
    activeConversation,
    draft,
    setDraft,
    inputRef,
    focusInput,
    startNewConversation,
    selectConversation,
    submitMessage,
    busy,
    error,
  }
}
