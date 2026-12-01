import { inflateRawSync } from 'node:zlib'
import { Parser } from 'htmlparser2'

export const MAX_ATTACHMENT_BYTES = 100 * 1024 * 1024
export const MAX_EXTRACTED_TEXT = 2_000_000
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

const TEXT_MIMES = new Set([
  'text/plain',
  'text/markdown',
  'text/csv',
  'application/json',
])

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

export function sanitizeAttachmentFilename(raw) {
  const base = String(raw || '')
    .replace(/[\0\r\n]/g, '')
    .split(/[/\\]/)
    .pop()
    ?.trim()
  if (!base || base.length > 200) return ''
  return base
}

export function fileExtension(filename) {
  const index = filename.lastIndexOf('.')
  return index > 0 ? filename.slice(index + 1).toLowerCase() : ''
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

export function isTextMime(mime) {
  return TEXT_MIMES.has(mime)
}

export function hasMaliciousScriptContent(text) {
  return SCRIPT_OR_BASH_PATTERNS.some((pattern) => pattern.test(text))
}

function hasPdfActiveToken(bytes, token) {
  let offset = 0
  while (offset < bytes.length) {
    const found = bytes.indexOf(token, offset)
    if (found === -1) return false
    const next = bytes[found + token.length]
    const delim =
      next === undefined ||
      next <= 0x20 ||
      [0x2f, 0x3c, 0x3e, 0x5b, 0x5d, 0x28, 0x29, 0x7b, 0x7d].includes(next)
    if (delim) return true
    offset = found + token.length
  }
  return false
}

function hasExecutableMagic(bytes) {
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
  if (bytes.length >= 4) {
    const u32 = bytes.readUInt32BE(0)
    if (
      [0xfeedface, 0xcefaedfe, 0xfeedfacf, 0xcffaedfe, 0xcafebabe].includes(
        u32,
      )
    ) {
      return true
    }
  }
  return false
}

export function validateAttachmentBuffer(bytes, mime) {
  if (!bytes?.length || bytes.length > MAX_ATTACHMENT_BYTES) {
    throw new Error('Attached file must be between 1 byte and 100 MB.')
  }
  if (hasExecutableMagic(bytes)) {
    throw new Error('Executable binary files are not allowed.')
  }
  if (mime === 'application/pdf') {
    if (bytes.subarray(0, 5).toString('latin1') !== '%PDF-') {
      throw new Error('File content does not match PDF format.')
    }
    for (const token of ['/JavaScript', '/JS', '/Launch', '/RichMedia']) {
      if (hasPdfActiveToken(bytes, token)) {
        throw new Error(
          'PDF files containing embedded scripts or launch actions are not allowed.',
        )
      }
    }
    return
  }
  if (
    mime ===
      'application/vnd.openxmlformats-officedocument.wordprocessingml.document' ||
    mime ===
      'application/vnd.openxmlformats-officedocument.presentationml.presentation'
  ) {
    if (bytes.subarray(0, 2).toString('latin1') !== 'PK') {
      throw new Error('File content does not match Office archive format.')
    }
    if (bytes.indexOf('vbaProject') !== -1) {
      throw new Error('Macro-enabled Office files are not allowed.')
    }
    return
  }
  if (isTextMime(mime)) {
    if (bytes.indexOf(0) !== -1) {
      throw new Error('Text attachments cannot contain binary null bytes.')
    }
    const decoder = new TextDecoder('utf-8', { fatal: true })
    const chunkBytes = 1024 * 1024
    let tail = ''
    for (let offset = 0; offset < bytes.length; offset += chunkBytes) {
      const slice = bytes.subarray(
        offset,
        Math.min(bytes.length, offset + chunkBytes),
      )
      const isLast = offset + chunkBytes >= bytes.length
      const decoded = decoder.decode(slice, { stream: !isLast })
      if (hasMaliciousScriptContent(tail + decoded)) {
        throw new Error(
          'Files containing malicious scripts or bash formatters are not allowed.',
        )
      }
      tail = decoded.slice(-512)
    }
    return
  }
  throw new Error('Unsupported attachment format.')
}

export function scanExtractedSections(sections) {
  for (const section of sections) {
    if (section?.text && hasMaliciousScriptContent(section.text)) {
      throw new Error(
        'Files containing malicious scripts or bash formatters are not allowed.',
      )
    }
  }
}

export function extractTextSections(bytes) {
  const limit = Math.min(bytes.length, MAX_EXTRACTED_TEXT * 2)
  const text = new TextDecoder('utf-8', { fatal: true })
    .decode(bytes.subarray(0, limit))
    .replace(/\0/g, '')
    .trim()
    .slice(0, MAX_EXTRACTED_TEXT)
  const sections = []
  if (!text) {
    return {
      sections,
      warnings: ['No readable text was found in this file.'],
    }
  }
  const paragraphs = text.split(/\n{2,}/)
  let buffer = ''
  for (const part of paragraphs) {
    const clean = part.trim()
    if (!clean) continue
    if (buffer.length + clean.length + 2 > 1600 && buffer) {
      sections.push({ text: buffer, page: null, heading: null })
      buffer = clean
    } else {
      buffer = buffer ? `${buffer}\n\n${clean}` : clean
    }
  }
  if (buffer) sections.push({ text: buffer, page: null, heading: null })
  return {
    sections,
    warnings:
      bytes.length > limit
        ? ['Large text file reached the extraction limit; leading content was indexed.']
        : [],
  }
}

function readZipXmlEntries(bytes, predicate) {
  let eocd = -1
  const minOffset = Math.max(0, bytes.length - 65557)
  for (let i = bytes.length - 22; i >= minOffset; i--) {
    if (bytes.readUInt32LE(i) === 0x06054b50) {
      eocd = i
      break
    }
  }
  if (eocd === -1) throw new Error('Invalid Office ZIP archive.')
  const totalEntries = bytes.readUInt16LE(eocd + 10)
  const cdOffset = bytes.readUInt32LE(eocd + 16)
  if (totalEntries > 5000 || cdOffset >= bytes.length) {
    throw new Error('Office archive exceeds structural limits.')
  }
  const files = []
  let pos = cdOffset
  let totalUncompressed = 0
  for (let i = 0; i < totalEntries && pos + 46 <= eocd; i++) {
    if (bytes.readUInt32LE(pos) !== 0x02014b50) break
    const method = bytes.readUInt16LE(pos + 10)
    const compressedSize = bytes.readUInt32LE(pos + 20)
    const uncompressedSize = bytes.readUInt32LE(pos + 24)
    const nameLen = bytes.readUInt16LE(pos + 28)
    const extraLen = bytes.readUInt16LE(pos + 30)
    const commentLen = bytes.readUInt16LE(pos + 32)
    const localOffset = bytes.readUInt32LE(pos + 42)
    const name = bytes.subarray(pos + 46, pos + 46 + nameLen).toString('utf8')
    pos += 46 + nameLen + extraLen + commentLen
    if (name.includes('vbaProject')) {
      throw new Error('Macro-enabled Office files are not allowed.')
    }
    totalUncompressed += uncompressedSize
    if (totalUncompressed > 200 * 1024 * 1024) {
      throw new Error('Expanded archive exceeds processing limits.')
    }
    if (!predicate(name)) continue
    if (localOffset + 30 > bytes.length || bytes.readUInt32LE(localOffset) !== 0x04034b50) {
      continue
    }
    const localNameLen = bytes.readUInt16LE(localOffset + 26)
    const localExtraLen = bytes.readUInt16LE(localOffset + 28)
    const dataStart = localOffset + 30 + localNameLen + localExtraLen
    const slice = bytes.subarray(dataStart, dataStart + compressedSize)
    const raw =
      method === 0
        ? slice
        : method === 8
          ? inflateRawSync(slice)
          : null
    if (raw) files.push({ name, text: raw.toString('utf8') })
  }
  return files
}

function xmlToPlainText(xml) {
  const chunks = []
  const parser = new Parser(
    {
      ontext(data) {
        if (data.trim()) chunks.push(data.trim())
      },
    },
    { xmlMode: true },
  )
  parser.write(xml)
  parser.end()
  return chunks.join(' ')
}

export function extractOfficeFallbackInNode(bytes, mime) {
  const isDocx = mime.includes('wordprocessingml')
  const entries = readZipXmlEntries(bytes, (name) =>
    isDocx
      ? name === 'word/document.xml'
      : /^ppt\/slides\/slide\d+\.xml$/.test(name),
  )
  if (!entries.length) {
    throw new Error('Office document does not contain readable content.')
  }
  entries.sort((a, b) =>
    a.name.localeCompare(b.name, undefined, { numeric: true }),
  )
  const sections = entries
    .map((entry, idx) => ({
      text: xmlToPlainText(entry.text).slice(0, MAX_EXTRACTED_TEXT),
      page: isDocx ? null : idx + 1,
      heading: null,
    }))
    .filter((section) => section.text)
  return { sections, warnings: [] }
}
