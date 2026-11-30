import { createHash } from 'node:crypto'
import { normalizeUrl, matchesHost } from './safety.js'

export function queriesFor(criteria) {
  const context = [
    criteria.board,
    criteria.educationLevel,
    criteria.grade === 'PRE_SCHOOL' ? 'Pre School' : `Class ${criteria.grade}`,
    criteria.subject,
    criteria.academicYear,
    criteria.language,
  ]
    .filter(Boolean)
    .join(' ')
  return [
    ...new Set(
      criteria.resourceTypes.map(
        (type) =>
          `${context} official ${type === 'TEXTBOOK' ? 'textbook PDF' : type.toLowerCase().replaceAll('_', ' ')}`,
      ),
    ),
  ]
}
export const criteriaKey = (criteria) =>
  createHash('sha256')
    .update(
      JSON.stringify(
        Object.fromEntries(
          Object.entries(criteria).sort(([a], [b]) => a.localeCompare(b)),
        ),
      ),
    )
    .digest('hex')
export function createSearchProvider(env = process.env, fetcher = fetch) {
  const name = env.KNOWLEDGE_SEARCH_PROVIDER || 'tavily'
  const configured =
    name === 'tavily'
      ? !!env.TAVILY_API_KEY
      : name === 'searxng'
        ? !!env.SEARXNG_URL
        : false
  return {
    name,
    configured,
    async search(query) {
      if (!configured)
        throw new Error(
          'Search provider is not configured. Official source links remain available.',
        )
      let response
      if (name === 'tavily')
        response = await fetcher('https://api.tavily.com/search', {
          method: 'POST',
          signal: AbortSignal.timeout(20000),
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${env.TAVILY_API_KEY}`,
          },
          body: JSON.stringify({
            query,
            max_results: 8,
            search_depth: 'basic',
            include_answer: false,
            include_raw_content: false,
          }),
        })
      else if (name === 'searxng') {
        const url = new URL(
          'search',
          env.SEARXNG_URL.endsWith('/')
            ? env.SEARXNG_URL
            : env.SEARXNG_URL + '/',
        )
        url.searchParams.set('q', query)
        url.searchParams.set('format', 'json')
        url.searchParams.set('categories', 'general')
        response = await fetcher(url, { signal: AbortSignal.timeout(20000) })
      } else throw new Error('Unsupported search provider.')
      if (!response.ok)
        throw new Error(`Search provider returned HTTP ${response.status}.`)
      const data = await response.json()
      return (data.results || []).slice(0, 8).flatMap((row) => {
        try {
          return [
            {
              title: String(row.title || 'Untitled resource').slice(0, 500),
              url: normalizeUrl(row.url),
              snippet: String(row.content || '').slice(0, 4000),
              publishedAt: row.published_date || null,
            },
          ]
        } catch {
          return []
        }
      })
    },
  }
}
export function evaluateResult(result, criteria, sources) {
  const host = new URL(result.url).hostname
  const source = sources.find(
    (source) =>
      source.is_active &&
      matchesHost(host, source.allowed_hosts) &&
      (source.board_codes.includes(criteria.boardCode) ||
        source.board_codes.includes('*')),
  )
  const text = `${result.title} ${result.snippet}`.toLowerCase()
  const grade = new RegExp(
    `(?:class|grade|standard|std)[ .:-]*${criteria.grade}(?!\\d)`,
    'i',
  ).test(text)
  const year =
    text.includes(criteria.academicYear) ||
    text.includes(criteria.academicYear.replace('-', '–'))
  return {
    source,
    relevance:
      (grade ? 0.4 : 0) +
      (year ? 0.3 : 0) +
      (criteria.subject && text.includes(criteria.subject.toLowerCase())
        ? 0.3
        : 0),
    credibility: source?.credibility_status === 'VERIFIED' ? 0.9 : 0.2,
    warnings: [
      ...(!source ? ['Publisher identity needs verification.'] : []),
      ...(!grade ? ['Requested class is not explicit.'] : []),
      ...(!year ? ['Academic year is not explicit.'] : []),
    ],
  }
}
