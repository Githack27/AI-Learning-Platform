export const MAX_ATTACHMENT_BYTES = 100 * 1024 * 1024
export const MAX_ATTACHMENTS_PER_MESSAGE = 5

export const ALLOWED_EXTENSIONS = new Map([
  ['pdf', 'application/pdf'],
  [
    'docx',
    'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  ],
  [
    'pptx',
    'application/vnd.openxmlformats-officedocument.presentationml.presentation',
  ],
  ['txt', 'text/plain'],
  ['md', 'text/markdown'],
  ['markdown', 'text/markdown'],
  ['csv', 'text/csv'],
  ['json', 'application/json'],
])

export const ACCEPTED_ATTACHMENT_ATTR =
  '.pdf,.docx,.pptx,.txt,.md,.markdown,.csv,.json'

const BLOCKED_EXTENSIONS = new Set([
  'sh',
  'bash',
  'zsh',
  'ksh',
  'csh',
  'fish',
  'dash',
  'bat',
  'cmd',
  'ps1',
  'psm1',
  'psd1',
  'vbs',
  'vbe',
  'wsf',
  'wsh',
  'js',
  'mjs',
  'cjs',
  'jsx',
  'ts',
  'tsx',
  'py',
  'pyc',
  'pyo',
  'pyw',
  'rb',
  'pl',
  'pm',
  'php',
  'phtml',
  'asp',
  'aspx',
  'jsp',
  'lua',
  'awk',
  'sed',
  'tcl',
  'cgi',
  'html',
  'htm',
  'xhtml',
  'svg',
  'hta',
  'jar',
  'war',
  'apk',
  'msi',
  'exe',
  'dll',
  'so',
  'dylib',
  'bin',
  'com',
  'scr',
  'pif',
  'reg',
  'inf',
  'lnk',
  'cpl',
  'msc',
  'app',
  'deb',
  'rpm',
  'docm',
  'xlsm',
  'pptm',
  'dotm',
  'xltm',
  'potm',
])

const BLOCKED_MIME_PREFIXES = [
  'text/html',
  'application/xhtml',
  'image/svg',
  'application/javascript',
  'text/javascript',
  'application/x-sh',
  'application/x-shellscript',
  'text/x-sh',
  'text/x-shellscript',
  'application/x-bash',
  'text/x-bash',
  'application/x-python',
  'text/x-python',
  'application/x-msdownload',
  'application/x-executable',
  'application/x-bat',
  'application/x-csh',
]

const SCRIPT_OR_BASH_PATTERNS = [
  /^\s*#![ \t]*\/(?:usr\/)?(?:local\/)?(?:bin\/)?(?:env[ \t]+)?(?:ba|z|k|da|fi)?sh\b/im,
  /^\s*#![ \t]*\/[^\n]*\b(?:python|perl|ruby|node|php|pwsh|powershell|awk)\b/im,
  /\bset\s+-(?:[euxo]+|o\s+(?:pipefail|errexit|nounset|xtrace))\b/m,
  /\bshopt\s+-[su]\b/,
  /\b(?:if|elif)\s+\[\[[^\n]+\]\]\s*(?:;\s*then|\n\s*then\b)/m,
  /\bcase\s+\$?\{?\w+\}?\s+in\b[\s\S]{0,400}\besac\b/,
  /<<-?\s*['"]?(?:EOF|END|SCRIPT|BASH)['"]?/,
  /(?:curl|wget|fetch)\s+[^\n]*\|\s*(?:ba|z|k|da)?sh\b/i,
  /\/dev\/(?:tcp|udp)\//,
  /\brm\s+-(?:rf|fr)\s+[/*~]/,
  /\bchmod\s+\+?x\b/,
  /\bmkfifo\b/,
  /<script\b/i,
  /<\/script>/i,
  /\bjavascript\s*:/i,
  /<\s*(?:iframe|object|embed|applet)\b/i,
  /\bon(?:load|error|click|mouseover|focus)\s*=\s*['"]/i,
  /\b(?:document\.(?:cookie|write|location)|window\.location\s*=|eval\s*\(|new\s+Function\s*\()/i,
  /\b(?:powershell(?:\.exe)?\s+-(?:e|enc|encodedcommand|noni|nop)|Invoke-Expression|IEX\s*\(|WScript\.Shell|Shell\.Application)\b/i,
  /\b(?:__import__\s*\(\s*['"]os['"]|os\.system\s*\(|subprocess\.(?:Popen|run|call)\s*\(|child_process)\b/i,
]

export function fileExtension(filename) {
  const clean = String(filename || '').trim()
  const index = clean.lastIndexOf('.')
  return index > 0 ? clean.slice(index + 1).toLowerCase() : ''
}

export function resolveAttachmentMime(filename, declaredMime = '') {
  const ext = fileExtension(filename)
  const mime = String(declaredMime || '')
    .split(';')[0]
    .trim()
    .toLowerCase()
  if (
    BLOCKED_EXTENSIONS.has(ext) ||
    BLOCKED_MIME_PREFIXES.some((prefix) => mime.startsWith(prefix))
  ) {
    return null
  }
  return ALLOWED_EXTENSIONS.get(ext) || null
}

export function hasMaliciousScriptContent(text) {
  return SCRIPT_OR_BASH_PATTERNS.some((pattern) => pattern.test(text))
}

function hasBlockedMagicBytes(bytes, mime) {
  if (bytes.length >= 2 && bytes[0] === 0x4d && bytes[1] === 0x5a) return true
  if (
    bytes.length >= 4 &&
    bytes[0] === 0x7f &&
    bytes[1] === 0x45 &&
    bytes[2] === 0x4c &&
    bytes[3] === 0x46
  ) {
    return true
  }
  const header = new TextDecoder('latin1').decode(bytes.subarray(0, 8192))
  if (mime === 'application/pdf') {
    if (!header.startsWith('%PDF-')) {
      return 'Invalid PDF header.'
    }
    if (/\/(?:JavaScript|JS|Launch|RichMedia)\b/.test(header)) {
      return 'PDF files containing active scripts are not allowed.'
    }
  }
  if (
    mime ===
      'application/vnd.openxmlformats-officedocument.wordprocessingml.document' ||
    mime ===
      'application/vnd.openxmlformats-officedocument.presentationml.presentation'
  ) {
    if (!(bytes[0] === 0x50 && bytes[1] === 0x4b)) {
      return 'Invalid Office document archive.'
    }
    if (/vbaProject/i.test(header)) {
      return 'Macro-enabled documents are not allowed.'
    }
  }
  return false
}

export async function validateAttachmentFile(file) {
  if (!file || !file.name) {
    return { ok: false, error: 'Choose a valid file to attach.' }
  }
  if (file.size <= 0) {
    return { ok: false, error: `${file.name} is empty.` }
  }
  if (file.size > MAX_ATTACHMENT_BYTES) {
    return {
      ok: false,
      error: `${file.name} exceeds the 100 MB file limit.`,
    }
  }
  const mime = resolveAttachmentMime(file.name, file.type)
  if (!mime) {
    return {
      ok: false,
      error: `${file.name} is not allowed. Attach PDF, DOCX, PPTX, TXT, MD, CSV, or JSON files without scripts or bash formatters.`,
    }
  }
  if (typeof file.slice === 'function') {
    const sampleSize = mime.startsWith('text/') || mime === 'application/json'
      ? Math.min(file.size, 2 * 1024 * 1024)
      : Math.min(file.size, 65536)
    const buffer = await file.slice(0, sampleSize).arrayBuffer()
    const bytes = new Uint8Array(buffer)
    const magicIssue = hasBlockedMagicBytes(bytes, mime)
    if (magicIssue) {
      return {
        ok: false,
        error:
          typeof magicIssue === 'string'
            ? magicIssue
            : `${file.name} contains executable or disallowed binary content.`,
      }
    }
    if (mime.startsWith('text/') || mime === 'application/json') {
      if (bytes.includes(0)) {
        return {
          ok: false,
          error: `${file.name} contains invalid binary bytes.`,
        }
      }
      let decoded
      try {
        decoded = new TextDecoder('utf-8', { fatal: true }).decode(bytes)
      } catch {
        return {
          ok: false,
          error: `${file.name} must be valid UTF-8 text.`,
        }
      }
      if (hasMaliciousScriptContent(decoded)) {
        return {
          ok: false,
          error: `${file.name} was blocked because it contains script or bash formatter syntax.`,
        }
      }
    }
  }
  return { ok: true, mime }
}

export function formatAttachmentSize(bytes) {
  if (!Number.isFinite(bytes) || bytes < 1024) return `${bytes || 0} B`
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`
}
