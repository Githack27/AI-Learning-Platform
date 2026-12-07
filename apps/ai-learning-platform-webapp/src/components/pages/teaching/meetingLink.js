export function meetingLink(value) {
  try {
    const url = new URL(value.trim())
    if (url.protocol === 'https:' && !url.username && !url.password) return url.href
  } catch {
    // The form displays an error for an invalid URL.
  }
  return null
}
