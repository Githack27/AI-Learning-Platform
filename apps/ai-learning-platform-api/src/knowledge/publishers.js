import { parse } from 'acorn'
import { parseDocument, DomUtils } from 'htmlparser2'
import robotsParser from 'robots-parser'
import { safeFetch, normalizeUrl, matchesHost } from './safety.js'

const clean = (text) =>
  String(text || '')
    .replace(/\s+/g, ' ')
    .trim()
const normalized = (text) => clean(text).normalize('NFKC').toLowerCase()
const elements = (html, tag) =>
  DomUtils.getElementsByTagName(tag, parseDocument(html).children, true)
function walk(node, visit) {
  const pending = [node]
  let count = 0
  while (pending.length) {
    const item = pending.pop()
    if (!item || typeof item !== 'object') continue
    if (++count > 150000)
      throw new Error('Publisher catalogue exceeds parsing limits.')
    visit(item)
    for (const value of Object.values(item)) {
      if (Array.isArray(value))
        pending.push(...value.filter((v) => v && typeof v === 'object'))
      else if (value && typeof value === 'object') pending.push(value)
    }
  }
}

// Read literal assignments from the publisher's class/subject selectors. Never execute JS.
export function parseNcertCatalogue(html) {
  const books = []
  for (const script of elements(html, 'script')) {
    const source = DomUtils.textContent(script)
    if (!source.includes('tbook.options')) continue
    let tree
    try {
      tree = parse(source, {
        ecmaVersion: 'latest',
        allowReturnOutsideFunction: true,
      })
    } catch {
      continue
    }
    walk(tree, (node) => {
      if (node.type !== 'IfStatement') return
      let grade, subject
      walk(node.test, (part) => {
        if (
          part.type !== 'BinaryExpression' ||
          !['==', '==='].includes(part.operator) ||
          part.right.type !== 'Literal'
        )
          return
        const left = source
          .slice(part.left.start, part.left.end)
          .replace(/\s+/g, '')
        if (left === 'document.test.tclass.value')
          grade = Number(part.right.value)
        if (/^document\.test\.tsubject\.options\[.*\]\.text$/.test(left))
          subject = clean(part.right.value)
      })
      if (!Number.isInteger(grade) || !subject || grade < 1 || grade > 13)
        return
      const options = new Map()
      walk(node.consequent, (part) => {
        if (
          part.type !== 'AssignmentExpression' ||
          part.operator !== '=' ||
          part.right.type !== 'Literal' ||
          typeof part.right.value !== 'string'
        )
          return
        const match =
          /^document\.test\.tbook\.options\[(\d+)\]\.(text|value)$/.exec(
            source.slice(part.left.start, part.left.end).replace(/\s+/g, ''),
          )
        if (!match || Number(match[1]) === 0) return
        const option = options.get(match[1]) || {}
        option[match[2]] = part.right.value
        options.set(match[1], option)
      })
      for (const option of options.values()) {
        const match = /^textbook\.php\?([a-z0-9]{4,15})=0-(\d{1,2})$/.exec(
          option.value || '',
        )
        if (match && option.text)
          books.push({
            grade,
            subject,
            title: clean(option.text),
            code: match[1],
            publishedChapterCount: Number(match[2]),
            pageUrl: 'https://ncert.nic.in/' + option.value,
          })
      }
    })
  }
  return [
    ...new Map(
      books.map((book) => [book.grade + ':' + book.code, book]),
    ).values(),
  ]
}
export function ncertLanguage(book) {
  for (const language of [
    'Tamil',
    'Telugu',
    'Malayalam',
    'English',
    'Hindi',
    'Urdu',
    'Marathi',
    'Gujarati',
    'Kannada',
    'Punjabi',
    'Odia',
    'Bengali',
    'Assamese',
    'Sanskrit',
  ])
    if (new RegExp('\\(' + language + '\\)', 'i').test(book.title))
      return language
  return { e: 'English', h: 'Hindi', u: 'Urdu' }[book.code[1]] || null
}
export function zipCatalogue(tail, totalSize) {
  let end = -1
  for (let i = tail.length - 22; i >= Math.max(0, tail.length - 65558); i--)
    if (tail.readUInt32LE(i) === 0x06054b50) {
      end = i
      break
    }
  if (end < 0)
    throw new Error('Publisher book archive has no readable directory.')
  const count = tail.readUInt16LE(end + 10),
    size = tail.readUInt32LE(end + 12),
    offset = tail.readUInt32LE(end + 16)
  if (count > 500 || offset + size > totalSize || size > tail.length)
    throw new Error('Publisher book directory exceeds limits.')
  let position = offset - (totalSize - tail.length)
  if (position < 0)
    throw new Error('Publisher book directory needs a larger range.')
  const names = []
  for (let i = 0; i < count; i++) {
    if (
      position + 46 > tail.length ||
      tail.readUInt32LE(position) !== 0x02014b50
    )
      throw new Error('Publisher book directory is invalid.')
    const nameLength = tail.readUInt16LE(position + 28),
      extraLength = tail.readUInt16LE(position + 30),
      commentLength = tail.readUInt16LE(position + 32)
    if (position + 46 + nameLength + extraLength + commentLength > tail.length)
      throw new Error('Publisher book directory is truncated.')
    const name = tail
      .subarray(position + 46, position + 46 + nameLength)
      .toString('utf8')
    if (!name.includes('..') && !name.includes('\\') && !name.startsWith('/'))
      names.push(name)
    position += 46 + nameLength + extraLength + commentLength
  }
  return names
}
export function publisherReader(
  source,
  fetcher = safeFetch,
  { maxRequests = 240, budgetMs = 240000 } = {},
) {
  const robots = new Map()
  let requests = 0
  const deadline = Date.now() + budgetMs
  const raw = async (url, options = {}) => {
    if (++requests > maxRequests || Date.now() > deadline)
      throw new Error('Publisher navigation reached its request or time limit.')
    const safe = normalizeUrl(url)
    if (!matchesHost(new URL(safe).hostname, source.allowed_hosts))
      throw new Error('Publisher link left the approved hosts.')
    return fetcher(safe, {
      allowedHosts: source.allowed_hosts,
      maxBytes: 1536 * 1024,
      timeout: 12000,
      ...options,
    })
  }
  return async (url, options = {}) => {
    const safe = normalizeUrl(url),
      origin = new URL(safe).origin
    if (!robots.has(origin)) {
      let policy = null
      try {
        const probe = await raw(origin + '/robots.txt', {
          maxBytes: 512,
          prefixBytes: 512,
          range: 'bytes=0-511',
        })
        if (!probe.mime.includes('html')) {
          const response = await raw(origin + '/robots.txt', {
            maxBytes: 256 * 1024,
          })
          policy = robotsParser(
            origin + '/robots.txt',
            response.bytes.toString('utf8'),
          )
        }
      } catch (error) {
        if (!/Source returned HTTP (404|410)/.test(error.message)) throw error
      }
      robots.set(origin, policy)
    }
    if (
      robots.get(origin)?.isAllowed(safe, 'LearningPlatformKnowledge') === false
    )
      throw new Error('Publisher robots policy disallows this path.')
    const result = await raw(safe, options)
    if (
      robots.get(origin)?.isAllowed(result.url, 'LearningPlatformKnowledge') ===
      false
    )
      throw new Error('Publisher robots policy disallows the redirected path.')
    return result
  }
}
const isPdf = (result) => result.bytes.subarray(0, 5).toString() === '%PDF-'
export async function resolveNcert(
  source,
  criteria,
  { fetcher = safeFetch, onBook = async () => {} } = {},
) {
  const read = publisherReader(source, fetcher)
  const catalogue = await read(source.source_url)
  const books = parseNcertCatalogue(catalogue.bytes.toString('utf8'))
    .filter(
      (book) =>
        (book.grade === Number(criteria.grade) ||
          (book.grade === 13 && ['11', '12'].includes(criteria.grade))) &&
        normalized(ncertLanguage(book)) === normalized(criteria.language),
    )
    .slice(0, 65)
  if (!books.length)
    throw new Error(
      'Publisher catalogue does not list books for this class and medium.',
    )
  let resolved = 0,
    partial = false
  for (const book of books) {
    try {
      const base = 'https://ncert.nic.in/textbook/pdf/',
        archive = base + book.code + 'dd.zip'
      const first = await read(base + book.code + '01.pdf', {
        range: 'bytes=0-511',
        prefixBytes: 512,
        maxBytes: 512,
      })
      if (!isPdf(first)) {
        partial = true
        continue
      }
      let chapters = [{ number: 1, title: 'Chapter PDF 1', url: first.url }],
        downloadUrl = null, chapterInventoryComplete = false
      try {
        const probe = await read(archive, {
          range: 'bytes=0-511',
          prefixBytes: 512,
          maxBytes: 512,
        })
        if (probe.bytes.readUInt32LE(0) !== 0x04034b50)
          throw new Error('Not a book archive.')
        downloadUrl = probe.url
        const tail = await read(archive, {
          range: 'bytes=-131072',
          maxBytes: 131072,
        })
        const total =
          Number(tail.contentRange?.split('/')[1]) || tail.bytes.length
        const names = zipCatalogue(tail.bytes, total)
        chapters = names
          .map((name) => name.split('/').pop())
          .flatMap((name) => {
            const match = new RegExp(
              '^' + book.code + '(\\d{2})\\.pdf$',
              'i',
            ).exec(name)
            return match
              ? [
                  {
                    number: Number(match[1]),
                    title: 'Chapter PDF ' + Number(match[1]),
                    url: base + name,
                  },
                ]
              : []
          })
          .filter((chapter) => chapter.number > 0)
          .sort((a, b) => a.number - b.number)
        chapterInventoryComplete = chapters.length > 0
        if (!chapters.length)
          chapters = [{ number: 1, title: 'Chapter PDF 1', url: first.url }]
        if (chapters.length > 1) {
          const last = await read(chapters.at(-1).url, {
            range: 'bytes=0-511',
            prefixBytes: 512,
            maxBytes: 512,
          })
          if (!isPdf(last)) throw new Error('Chapter link verification failed.')
        }
      } catch {
        partial = true
        chapterInventoryComplete = false
        chapters = [{ number: 1, title: 'Chapter PDF 1', url: first.url }]
      }
      const metadata = {
        resolver: 'NCERT',
        bookCode: book.code,
        subjectBookCodes: books.filter(entry => entry.subject === book.subject).map(entry => entry.code),
        chapterInventoryComplete,
        bookPage: book.pageUrl,
        downloadUrl,
        chapters,
        verifiedAt: new Date().toISOString(),
        editionVerified: false,
        editionNote:
          'Current publisher catalogue; confirm the edition against your academic-year syllabus.',
      }
      await onBook({
        title: book.title + ' — NCERT Class ' + criteria.grade,
        subject: book.subject,
        url: first.url,
        metadata,
      })
      resolved++
    } catch {
      partial = true
    }
  }
  if (!resolved)
    throw new Error(
      'Publisher returned no verifiable textbook files. Existing references are preserved.',
    )
  return { resolved, partial: partial || resolved < books.length }
}

export function htmlLinks(html, base, allowedHosts) {
  return elements(html, 'a')
    .slice(0, 1500)
    .flatMap((node) => {
      try {
        const url = normalizeUrl(new URL(node.attribs?.href || '', base).href)
        if (!matchesHost(new URL(url).hostname, allowedHosts)) return []
        return [
          {
            url,
            title: clean(DomUtils.textContent(node)),
            context: boundedText(node.parent),
          },
        ]
      } catch {
        return []
      }
    })
}
function boundedText(node) {
  const pending = [node],
    parts = []
  let length = 0,
    seen = 0
  while (pending.length && length < 1500 && seen++ < 1000) {
    const item = pending.pop()
    if (item?.type === 'text') {
      parts.push(item.data.slice(0, 1500 - length))
      length += item.data.length
    } else if (item?.children)
      pending.push(...item.children.slice(0, 200).reverse())
  }
  return clean(parts.join(' ')).slice(0, 1500)
}
const romanGrades = [
  '',
  'I',
  'II',
  'III',
  'IV',
  'V',
  'VI',
  'VII',
  'VIII',
  'IX',
  'X',
  'XI',
  'XII',
]
function classEvidence(text) {
  const values = new Set(
    [
      ...text.matchAll(
        /(?:class|std\.?|standard|grade)\s*[-:]?\s*(\d{1,2}|[IVX]{1,4})(?![\dIVX])/gi,
      ),
    ].map((match) =>
      /^\d+$/.test(match[1])
        ? Number(match[1])
        : romanGrades.indexOf(match[1].toUpperCase()),
    ),
  )
  return values
}
function classMatches(text, grade) {
  const values = classEvidence(text)
  return values.size === 1 && values.has(Number(grade))
}
function publicForms(html, base, source, criteria) {
  const result = []
  for (const form of elements(html, 'form').slice(0, 10)) {
    if (form.attribs?.method && form.attribs.method.toLowerCase() !== 'get')
      continue
    let url
    try {
      url = new URL(form.attribs?.action || base, base)
      if (!matchesHost(url.hostname, source.allowed_hosts)) continue
    } catch {
      continue
    }
    let gradeMatched = false,
      mediumMatched = false
    for (const select of DomUtils.getElementsByTagName(
      'select',
      form.children,
      true,
    ).slice(0, 20)) {
      const name = select.attribs?.name
      if (!/^[a-z0-9_-]{1,80}$/i.test(name || '')) continue
      const options = DomUtils.getElementsByTagName(
        'option',
        select.children,
        true,
      )
      let option
      if (/class|grade|standard|std/i.test(name)) {
        option = options.find(
          (o) =>
            classMatches(DomUtils.textContent(o), criteria.grade) ||
            clean(DomUtils.textContent(o)) === criteria.grade,
        )
        gradeMatched = !!option
      } else if (/medium|language|lang/i.test(name)) {
        option = options.find(
          (o) =>
            normalized(DomUtils.textContent(o)) ===
            normalized(criteria.language),
        )
        mediumMatched = !!option
      }
      if (option) {
        const value =
          option.attribs?.value ?? clean(DomUtils.textContent(option))
        if (value.length <= 200) url.searchParams.set(name, value)
      }
    }
    if (gradeMatched)
      result.push({
        url: normalizeUrl(url.href),
        depth: 1,
        gradeMatched,
        mediumMatched,
      })
  }
  return result
}
export async function resolvePublisher(
  source,
  criteria,
  { fetcher = safeFetch, onBook = async () => {} } = {},
) {
  if (
    new URL(source.source_url).hostname.replace(/^www\./, '') ===
      'ncert.nic.in' &&
    criteria.boardCode === 'CBSE'
  )
    return resolveNcert(source, criteria, { fetcher, onBook })
  const read = publisherReader(source, fetcher),
    pending = [
      {
        url: source.source_url,
        depth: 0,
        gradeMatched: false,
        mediumMatched: false,
      },
    ],
    visited = new Set()
  let resolved = 0
  while (pending.length && visited.size < 12 && resolved < 60) {
    const item = pending.shift()
    if (visited.has(item.url)) continue
    visited.add(item.url)
    try {
      const page = await read(item.url)
      if (!page.mime.includes('html')) continue
      const html = page.bytes.toString('utf8'),
        heading = elements(html, 'title')
          .concat(elements(html, 'h1'), elements(html, 'h2'))
          .map(DomUtils.textContent)
          .join(' ')
      const gradeMatched = classEvidence(heading).size
          ? classMatches(heading, criteria.grade)
          : item.gradeMatched,
        mediumMatched =
          item.mediumMatched ||
          normalized(heading).includes(normalized(criteria.language))
      const links = htmlLinks(html, page.url, source.allowed_hosts)
      if (item.depth < 3)
        for (const form of publicForms(html, page.url, source, criteria))
          if (pending.length < 80)
            pending.push({ ...form, depth: item.depth + 1 })
      for (const link of links) {
        const grade = classEvidence(link.title).size
            ? classMatches(link.title, criteria.grade)
            : gradeMatched || classMatches(link.context, criteria.grade),
          medium =
            mediumMatched ||
            normalized(link.title + ' ' + link.context).includes(
              normalized(criteria.language),
            )
        if (
          /\.pdf(?:\?|$)/i.test(link.url) &&
          grade &&
          medium &&
          link.title.length > 2
        ) {
          const probe = await read(link.url, {
            range: 'bytes=0-511',
            prefixBytes: 512,
            maxBytes: 512,
          })
          if (isPdf(probe)) {
            await onBook({
              title: link.title,
              subject: criteria.subject || null,
              url: probe.url,
              metadata: {
                resolver: 'PUBLISHER_LINKS',
                verifiedAt: new Date().toISOString(),
                editionVerified: false,
                editionNote:
                  'Class and medium matched on the publisher catalogue. Check the edition against your syllabus.',
              },
            })
            resolved++
          }
        } else if (
          item.depth < 3 &&
          pending.length < 80 &&
          /book|text|e-book|class|standard|std|medium/i.test(
            link.title + ' ' + link.url,
          )
        )
          pending.push({
            url: link.url,
            depth: item.depth + 1,
            gradeMatched: grade,
            mediumMatched: medium,
          })
      }
    } catch {
      /* Continue other public catalogue branches; no arbitrary scripts are executed. */
    }
  }
  return { resolved, partial: true }
}
