export async function executeCode(payload, signal) {
  const response = await fetch('/api/code/execute', {
    method: 'POST',
    credentials: 'same-origin',
    signal: AbortSignal.any([signal, AbortSignal.timeout(75000)]),
    headers: { 'Content-Type': 'application/json', 'X-CSRF-Protection': '1' },
    body: JSON.stringify(payload),
  })
  const result = await response.json()
  if (!response.ok)
    throw Error(result.message || 'Code execution is temporarily unavailable.')
  return {
    ...result,
    text:
      result.stdout ||
      (result.ok
        ? payload.action === 'check' ||
          ['xml', 'css'].includes(payload.language)
          ? 'Syntax and applicable type checks passed.'
          : 'Program finished without output.'
        : ''),
    error:
      result.stderr ||
      (result.ok
        ? null
        : result.diagnostics.map((d) => d.message).join('\n') ||
          'Code validation failed.'),
  }
}
