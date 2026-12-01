import { lookup } from 'node:dns/promises'
import { isIP, BlockList } from 'node:net'
import { Agent, fetch } from 'undici'
import robotsParser from 'robots-parser'
import { readFileSync } from 'node:fs'
import { rootCertificates } from 'node:tls'
import { X509Certificate } from 'node:crypto'

const blocked = new BlockList()
for (const [network, bits] of [
  ['2001::', 23],
  ['2001:db8::', 32],
  ['2002::', 16],
  ['3fff::', 20],
])
  blocked.addSubnet(network, bits, 'ipv6')
for (const [net, bits] of [
  ['0.0.0.0', 8],
  ['10.0.0.0', 8],
  ['100.64.0.0', 10],
  ['127.0.0.0', 8],
  ['169.254.0.0', 16],
  ['172.16.0.0', 12],
  ['192.0.0.0', 24],
  ['192.0.2.0', 24],
  ['192.168.0.0', 16],
  ['198.18.0.0', 15],
  ['198.51.100.0', 24],
  ['203.0.113.0', 24],
  ['224.0.0.0', 3],
])
  blocked.addSubnet(net, bits, 'ipv4')
export function publicAddress(address) {
  if (isIP(address) === 4) return !blocked.check(address, 'ipv4')
  // Public global unicast only; excludes loopback, mapped IPv4, local/link-local and multicast.
  return (
    isIP(address) === 6 &&
    /^[23][0-9a-f]{3}:/i.test(address) &&
    !blocked.check(address, 'ipv6')
  )
}
export function normalizeUrl(value) {
  const url = new URL(value)
  if (
    !['http:', 'https:'].includes(url.protocol) ||
    url.username ||
    url.password ||
    (url.port && !['80', '443'].includes(url.port)) ||
    url.hostname.length > 253
  )
    throw new Error('Unsupported source URL.')
  if (isIP(url.hostname.replace(/^\[|\]$/g, '')))
    throw new Error('Source URLs must use a public hostname.')
  url.hash = ''
  for (const key of [...url.searchParams.keys()])
    if (/^(utm_|fbclid|gclid)/i.test(key)) url.searchParams.delete(key)
  url.searchParams.sort()
  return url.href
}
export function matchesHost(host, allowed) {
  return allowed.some(
    (domain) => host === domain || host.endsWith('.' + domain),
  )
}
export function validateDocumentBytes(bytes, mime) {
  const office = [
    'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    'application/vnd.openxmlformats-officedocument.presentationml.presentation',
  ]
  if (mime === 'application/pdf' && bytes.subarray(0, 5).toString() === '%PDF-')
    return
  if (office.includes(mime) && bytes.subarray(0, 2).toString() === 'PK') return
  if (['text/plain', 'text/html'].includes(mime) && !bytes.includes(0)) return
  throw new Error('Document content does not match a supported format.')
}
async function pinnedLookup(hostname, options, callback) {
  try {
    const records = await lookup(hostname, { all: true, verbatim: true })
    if (
      !records.length ||
      records.some((record) => !publicAddress(record.address))
    )
      throw new Error('Source resolves to a restricted network.')
    callback(
      null,
      options.all ? records : records[0].address,
      records[0].family,
    )
  } catch (error) {
    callback(error)
  }
}
const dispatcher = new Agent({
  connect: { lookup: pinnedLookup, timeout: 5000 },
  connections: 4,
  keepAliveTimeout: 1000,
})
// NCERT omits this intermediate. It is cross-signed by an existing trusted root;
// complete that chain without disabling hostname, expiry, DNS or TLS checks.
const crossSign = readFileSync(
  new URL('./certificates/root-ye-by-x2.pem', import.meta.url),
  'utf8',
)
const certificate = new X509Certificate(crossSign)
if (
  !rootCertificates.some((pem) => {
    const root = new X509Certificate(pem)
    return certificate.checkIssued(root) && certificate.verify(root.publicKey)
  })
)
  throw new Error(
    'Publisher certificate chain does not lead to a trusted root.',
  )
const ncertDispatcher = new Agent({
  connect: {
    lookup: pinnedLookup,
    timeout: 5000,
    ca: [...rootCertificates, crossSign],
  },
  connections: 3,
  keepAliveTimeout: 1000,
})
export async function safeFetch(
  value,
  {
    maxBytes = 20 * 1024 * 1024,
    allowedHosts,
    timeout = 20000,
    range,
    ifRange,
    prefixBytes,
    signal: externalSignal,
  } = {},
) {
  let url = normalizeUrl(value)
  const signal = externalSignal
    ? AbortSignal.any([externalSignal, AbortSignal.timeout(timeout)])
    : AbortSignal.timeout(timeout)
  for (let redirects = 0; redirects <= 4; redirects++) {
    const parsed = new URL(url)
    if (allowedHosts && !matchesHost(parsed.hostname, allowedHosts))
      throw new Error('Redirect left the approved source hosts.')
    const response = await fetch(url, {
      dispatcher: matchesHost(parsed.hostname, ['ncert.nic.in'])
        ? ncertDispatcher
        : dispatcher,
      redirect: 'manual',
      signal,
      headers: {
        'User-Agent': 'LearningPlatformKnowledge/1.0',
        ...(range ? { Range: range, 'Accept-Encoding': 'identity' } : {}),
        ...(ifRange ? { 'If-Range': ifRange } : {}),
        Accept:
          'application/pdf,text/html,text/plain,application/vnd.openxmlformats-officedocument.*',
      },
    })
    if ([301, 302, 303, 307, 308].includes(response.status)) {
      await response.body?.cancel()
      const target = normalizeUrl(
        new URL(response.headers.get('location'), url).href,
      )
      if (
        new URL(url).protocol === 'https:' &&
        new URL(target).protocol !== 'https:'
      )
        throw new Error('HTTPS downgrade is not allowed.')
      url = target
      continue
    }
    if (!response.ok) {
      await response.body?.cancel()
      throw new Error(`Source returned HTTP ${response.status}.`)
    }
    if (
      !prefixBytes &&
      Number(response.headers.get('content-length')) > maxBytes
    ) {
      await response.body?.cancel()
      throw new Error('Document exceeds the size limit.')
    }
    const chunks = []
    let size = 0
    const reader = response.body.getReader()
    try {
      while (true) {
        const { done, value: chunk } = await reader.read()
        if (done) break
        if (prefixBytes) {
          const part = chunk.subarray(0, Math.min(prefixBytes, maxBytes) - size)
          chunks.push(part)
          size += part.length
          if (size >= Math.min(prefixBytes, maxBytes)) break
        } else {
          size += chunk.length
          if (size > maxBytes)
            throw new Error('Document exceeds the size limit.')
          chunks.push(chunk)
        }
      }
    } finally {
      await reader.cancel().catch(() => {})
    }
    return {
      url,
      bytes: Buffer.concat(chunks),
      mime: (response.headers.get('content-type') || '').split(';')[0].trim(),
      contentRange: response.headers.get('content-range'),
      etag: response.headers.get('etag'),
      lastModified: response.headers.get('last-modified'),
    }
  }
  throw new Error('Too many source redirects.')
}
export async function permittedDownload(url, source) {
  if (
    source.access_mode !== 'DOWNLOAD_ALLOWED' ||
    !source.license_name ||
    !source.license_url
  )
    throw new Error(
      'Redistribution permission is not recorded. Use the official link.',
    )
  const robotsUrl = new URL('/robots.txt', url).href
  const robots = await safeFetch(robotsUrl, {
    maxBytes: 256 * 1024,
    allowedHosts: source.allowed_hosts,
  })
  if (
    robotsParser(robotsUrl, robots.bytes.toString('utf8')).isAllowed(
      url,
      'LearningPlatformKnowledge',
    ) === false
  )
    throw new Error('Source robots policy disallows acquisition.')
}
