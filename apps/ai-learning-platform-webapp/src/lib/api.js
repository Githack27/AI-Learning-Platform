export async function api(path, { body, signal, ...options } = {}) {
  const method = String(options.method || 'GET').toUpperCase()
  const needsCsrf =
    body !== undefined || ['POST', 'PUT', 'PATCH', 'DELETE'].includes(method)
  const response = await fetch(`/api${path}`, {
    credentials: 'same-origin',
    signal: signal || AbortSignal.timeout(20000),
    ...options,
    headers: {
      ...(needsCsrf ? { 'X-CSRF-Protection': '1' } : {}),
      ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}),
      ...options.headers,
    },
    ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
  })
  const data = await response.json().catch(() => ({}))
  if (!response.ok) {
    const error = new Error(
      data.message || 'Unable to connect. Please try again.',
    )
    error.status = response.status
    error.fields = data.fields || {}
    throw error
  }
  return data
}
