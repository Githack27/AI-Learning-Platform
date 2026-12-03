function sanitizeFilename(title) {
  const withoutControls = Array.from(String(title || 'conversation'))
    .filter((ch) => ch.charCodeAt(0) >= 32)
    .join('')
  const cleaned = withoutControls
    .replace(/[\\/:*?"<>|]/g, '')
    .replace(/\s+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^[-.]+|[-.]+$/g, '')
    .slice(0, 80)
  return (cleaned || 'conversation') + '.md'
}

/**
 * Formats an exported conversation payload into clean readable Markdown.
 */
export function formatConversationMarkdown(conversation) {
  const title = conversation?.title?.trim() || 'Conversation'
  const lines = [`# ${title}`]
  if (conversation?.updatedAt) {
    const parsed = new Date(conversation.updatedAt)
    if (!Number.isNaN(parsed.getTime())) {
      lines.push('', `- **Updated:** ${parsed.toISOString()}`)
    }
  }
  lines.push('', '---')
  const messages = Array.isArray(conversation?.messages)
    ? conversation.messages
    : []
  for (const msg of messages) {
    const heading = msg.role === 'user' ? 'You' : 'Personal Assistant'
    lines.push('', `## ${heading}`, '')
    if (msg.role === 'user' && Array.isArray(msg.attachments) && msg.attachments.length) {
      lines.push(
        `> Attachments: ${msg.attachments.map((file) => file.name).join(', ')}`,
        '',
      )
    }
    lines.push(String(msg.content || '').trimEnd())
    if (msg.role !== 'user' && Array.isArray(msg.citations) && msg.citations.length) {
      lines.push('', '**Sources:**')
      for (const citation of msg.citations) {
        const page = citation.page ? ` (p. ${citation.page})` : ''
        lines.push(`- [${citation.number}] ${citation.title}${page}`)
      }
    }
  }
  return lines.join('\n') + '\n'
}

/**
 * Triggers a browser file download of the conversation rendered as Markdown.
 */
export function downloadConversationMarkdown(conversation) {
  const markdown = formatConversationMarkdown(conversation)
  const blob = new Blob([markdown], { type: 'text/markdown;charset=utf-8' })
  const url = URL.createObjectURL(blob)
  try {
    const link = document.createElement('a')
    link.href = url
    link.download = sanitizeFilename(conversation?.title)
    link.style.display = 'none'
    document.body.appendChild(link)
    link.click()
    link.remove()
  } finally {
    setTimeout(() => URL.revokeObjectURL(url), 1000)
  }
}
