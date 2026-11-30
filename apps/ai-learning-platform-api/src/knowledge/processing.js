export function chunkSections(sections, maxLength = 1800) {
  const chunks = []
  for (const section of sections)
    for (
      let offset = 0;
      offset < section.text.length;
      offset += maxLength - 200
    ) {
      const text = section.text.slice(offset, offset + maxLength).trim()
      if (text)
        chunks.push({
          chunk_content: text,
          chunk_index: chunks.length,
          page_number: section.page ?? null,
          metadata: { heading: section.heading ?? null },
        })
      if (chunks.length >= 5000) return chunks
    }
  return chunks
}
export async function extractDocument(bytes, mime) {
  if (!process.env.KNOWLEDGE_INTERNAL_TOKEN)
    throw new Error('Document processor authentication is not configured.')
  const response = await fetch(
    `${process.env.PYTHON_SERVICE_URL || 'http://python:8000'}/internal/knowledge/extract`,
    {
      method: 'POST',
      signal: AbortSignal.timeout(65000),
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${process.env.KNOWLEDGE_INTERNAL_TOKEN}`,
      },
      body: JSON.stringify({ mime, content: bytes.toString('base64') }),
    },
  )
  if (!response.ok)
    throw new Error(`Document processor returned HTTP ${response.status}.`)
  const result = await response.json()
  if (
    !Array.isArray(result.sections) ||
    result.sections.some((section) => typeof section.text !== 'string')
  )
    throw new Error('Invalid extraction output.')
  return result
}
