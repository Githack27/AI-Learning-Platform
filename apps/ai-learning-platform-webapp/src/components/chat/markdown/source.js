// Normalize common LLM math delimiters for display, retaining source offsets for copy.
// Fenced/indented code and inline code are deliberately passed through unchanged.
export function prepareMarkdown(raw) {
  const chunks = [],
    changes = []
  let cursor = 0,
    length = 0,
    hasMath = false
  const append = (text) => {
    chunks.push(text)
    length += text.length
  }
  const replace = (end, text) => {
    changes.push({
      start: length,
      end: length + text.length,
      originalStart: cursor,
      originalEnd: end,
    })
    append(text)
    cursor = end
    hasMath = true
  }
  const closing = (delimiter, from) => {
    let at = from
    while ((at = raw.indexOf(delimiter, at)) !== -1) {
      let slashes = 0
      for (let j = at - 1; j >= 0 && raw[j] === '\\'; j--) slashes++
      if (slashes % 2 === 0) return at
      at += delimiter.length
    }
    return -1
  }
  while (cursor < raw.length) {
    const lineStart = cursor === 0 || raw[cursor - 1] === '\n'
    if (lineStart) {
      const lineEnd = raw.indexOf('\n', cursor)
      const line = raw.slice(cursor, lineEnd === -1 ? raw.length : lineEnd)
      const fence = /^(?:[ \t]*>[ \t]*)*[ ]{0,3}(`{3,}|~{3,})/.exec(line)
      if (fence) {
        if (/^\s*(?:>\s*)*(?:`{3,}|~{3,})math(?:\s|$)/.test(line))
          hasMath = true
        const endFence = new RegExp(
          '^(?:[ \\t]*>[ \\t]*)*[ ]{0,3}' +
            fence[1][0] +
            '{' +
            fence[1].length +
            ',}[ \\t]*\\r?$',
          'gm',
        )
        endFence.lastIndex = lineEnd === -1 ? raw.length : lineEnd + 1
        const end = endFence.exec(raw)
        const next = end ? end.index + end[0].length : raw.length
        append(raw.slice(cursor, next))
        cursor = next
        continue
      }
      if (/^(?: {4}|\t)/.test(line)) {
        const next = lineEnd === -1 ? raw.length : lineEnd + 1
        append(raw.slice(cursor, next))
        cursor = next
        continue
      }
    }
    if (raw[cursor] === '`') {
      const run = /^`+/.exec(raw.slice(cursor))[0]
      let end = raw.indexOf(run, cursor + run.length)
      while (
        end !== -1 &&
        (raw[end - 1] === '`' || raw[end + run.length] === '`')
      )
        end = raw.indexOf(run, end + run.length)
      if (end !== -1) {
        append(raw.slice(cursor, end + run.length))
        cursor = end + run.length
        continue
      }
    }
    if (raw.startsWith('\\\\', cursor)) {
      append('\\\\')
      cursor += 2
      continue
    }
    const opener = raw.slice(cursor, cursor + 2)
    if (raw.startsWith('\\begin{', cursor)) {
      const environment =
        /^\\begin\{(align\*?|aligned|equation\*?|gather\*?)\}/.exec(
          raw.slice(cursor),
        )?.[1]
      if (environment) {
        const delimiter = '\\end{' + environment + '}'
        const end = closing(delimiter, cursor + environment.length + 8)
        if (end !== -1) {
          replace(
            end + delimiter.length,
            '\n\n$$\n' + raw.slice(cursor, end + delimiter.length) + '\n$$\n\n',
          )
          continue
        }
      }
    }
    if (opener === '\\(' || opener === '\\[') {
      const end = closing(opener === '\\(' ? '\\)' : '\\]', cursor + 2)
      if (end !== -1) {
        const expression = raw.slice(cursor + 2, end)
        replace(
          end + 2,
          opener === '\\('
            ? '$' + expression + '$'
            : '\n\n$$\n' + expression + '\n$$\n\n',
        )
        continue
      }
    }
    if (raw[cursor] === '$' && raw[cursor - 1] !== '\\') {
      const delimiter = raw[cursor + 1] === '$' ? '$$' : '$'
      const end = closing(delimiter, cursor + delimiter.length)
      if (end !== -1) {
        hasMath = true
        append(raw.slice(cursor, end + delimiter.length))
        cursor = end + delimiter.length
        continue
      }
    }
    append(raw[cursor++])
  }
  const originalOffset = (offset, end = false) => {
    let delta = 0
    for (const change of changes) {
      if (offset < change.start) break
      if (offset < change.end)
        return end ? change.originalEnd : change.originalStart
      delta +=
        change.originalEnd - change.originalStart - (change.end - change.start)
    }
    return offset + delta
  }
  return {
    source: chunks.join(''),
    hasMath,
    originalRange: (position) =>
      position?.start?.offset != null && position?.end?.offset != null
        ? raw.slice(
            originalOffset(position.start.offset),
            originalOffset(position.end.offset, true),
          )
        : null,
  }
}

export function sourceBlocks(prepared, blocks) {
  return () => (tree) => {
    let count = 0
    const visit = (node) => {
      if (node.type === 'code') {
        const id = 'block-' + count++
        blocks.set(id, {
          raw: prepared.originalRange(node.position),
          content: node.value || '',
          language: node.lang || 'text',
          meta: node.meta || '',
        })
        node.data = {
          ...node.data,
          hProperties: { ...node.data?.hProperties, dataMdBlock: id },
        }
      }
      if (node.type === 'blockquote') {
        const text = node.children?.[0]?.children?.[0]
        const alert =
          text?.type === 'text' &&
          /^\[!(NOTE|TIP|IMPORTANT|WARNING|CAUTION)\](?:\n|$)/.exec(text.value)
        if (alert) {
          text.value = text.value.slice(alert[0].length)
          node.data = {
            ...node.data,
            hProperties: {
              ...node.data?.hProperties,
              dataAlertType: alert[1].toLowerCase(),
            },
          }
        }
      }
      node.children?.forEach(visit)
    }
    visit(tree)
  }
}

export function localAnchors(prefix) {
  return () => (tree) => {
    const ids = new Set(),
      elements = []
    const visit = (node) => {
      if (node.type === 'element') {
        elements.push(node)
        if (node.properties?.id) ids.add(node.properties.id)
      }
      node.children?.forEach(visit)
    }
    visit(tree)
    for (const node of elements) {
      const href = node.properties?.href
      if (
        typeof href === 'string' &&
        href.startsWith('#') &&
        ids.has(prefix + href.slice(1))
      )
        node.properties.href = '#' + prefix + href.slice(1)
      if (Array.isArray(node.properties?.ariaDescribedBy))
        node.properties.ariaDescribedBy = node.properties.ariaDescribedBy.map(
          (id) => (ids.has(prefix + id) ? prefix + id : id),
        )
    }
  }
}
