const loopbackHosts = ['localhost', '127.0.0.1', '[::1]']

// Accept local browser aliases only when APP_ORIGIN itself is loopback.
// Never derive trusted origins from caller-controlled Host/forwarding headers.
export function allowedAppOrigins(appOrigin) {
  let configured
  try {
    configured = new URL(appOrigin)
  } catch {
    throw new Error('APP_ORIGIN must be an absolute HTTP(S) origin.')
  }
  if (
    !['http:', 'https:'].includes(configured.protocol) ||
    configured.username ||
    configured.password ||
    configured.pathname !== '/' ||
    configured.search ||
    configured.hash
  ) {
    throw new Error(
      'APP_ORIGIN must be an HTTP(S) origin without credentials, a path, query or fragment.',
    )
  }
  const origins = new Set([configured.origin])
  if (loopbackHosts.includes(configured.hostname)) {
    for (const hostname of loopbackHosts) {
      const alias = new URL(configured.origin)
      alias.hostname = hostname
      origins.add(alias.origin)
    }
  }
  return origins
}
