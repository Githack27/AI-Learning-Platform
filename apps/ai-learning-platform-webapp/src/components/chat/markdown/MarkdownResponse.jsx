import { memo, useEffect, useId, useMemo, useState } from 'react'
import Markdown, { defaultUrlTransform } from 'react-markdown'
import remarkGfm from 'remark-gfm'
import remarkMath from 'remark-math'
import remarkBreaks from 'remark-breaks'
import rehypeRaw from 'rehype-raw'
import rehypeSanitize, { defaultSchema } from 'rehype-sanitize'
import { CodeBlock, MarkdownTable } from './blocks.jsx'
import { localAnchors, prepareMarkdown, sourceBlocks } from './source.js'
import './markdown.css'

let mathModule
const loadMath = () => (mathModule ??= import('./math.js'))
const mathOptions = {
  trust: false,
  strict: 'ignore',
  throwOnError: false,
  maxExpand: 200,
  maxSize: 10,
  errorColor: '#9f3446',
}

function safeUrl(value, key) {
  const safe = defaultUrlTransform(value)
  if (!safe) return ''
  try {
    const protocol = new URL(safe, 'https://markdown.invalid').protocol
    return (key === 'src'
      ? ['https:', 'http:']
      : ['https:', 'http:', 'mailto:', 'tel:']
    ).includes(protocol)
      ? safe
      : ''
  } catch {
    return ''
  }
}
const textContent = (node) =>
  node.type === 'text'
    ? node.value
    : (node.children || []).map(textContent).join('')

export default memo(function MarkdownResponse({ content }) {
  const id = useId()
  const prefix = 'response-' + id.replace(/[^a-zA-Z0-9_-]/g, '') + '-'
  const prepared = useMemo(() => prepareMarkdown(content), [content])
  const [mathPlugin, setMathPlugin] = useState(null)
  useEffect(() => {
    if (!prepared.hasMath || mathPlugin) return
    let active = true
    loadMath()
      .then((module) => {
        if (active) setMathPlugin(() => module.default)
      })
      .catch(() => {
        /* The original equation stays readable if the math chunk cannot load. */
      })
    return () => {
      active = false
    }
  }, [prepared.hasMath, mathPlugin])

  const configuration = useMemo(() => {
    const blocks = new Map()
    const schema = {
      ...defaultSchema,
      clobberPrefix: prefix,
      tagNames: [
        ...new Set([
          ...defaultSchema.tagNames,
          'details',
          'summary',
          'mark',
          'kbd',
          'sub',
          'sup',
          'small',
          'abbr',
          'ins',
          'dl',
          'dt',
          'dd',
          'caption',
        ]),
      ],
      strip: [
        ...new Set([
          ...(defaultSchema.strip || []),
          'script',
          'style',
          'iframe',
          'object',
          'embed',
          'form',
        ]),
      ],
      attributes: {
        ...defaultSchema.attributes,
        code: [
          ...(defaultSchema.attributes.code || []).filter(
            (attribute) =>
              !Array.isArray(attribute) || attribute[0] !== 'className',
          ),
          'dataMdBlock',
          ['className', /^language-[\w+-]+$/, 'math-inline', 'math-display'],
        ],
        blockquote: [
          ...(defaultSchema.attributes.blockquote || []),
          ['dataAlertType', 'note', 'tip', 'important', 'warning', 'caution'],
        ],
        th: [
          ...(defaultSchema.attributes.th || []),
          'colSpan',
          'rowSpan',
          'align',
        ],
        td: [
          ...(defaultSchema.attributes.td || []),
          'colSpan',
          'rowSpan',
          'align',
        ],
      },
    }
    const components = {
      pre({ node }) {
        const code = node.children?.find((child) => child.tagName === 'code')
        const candidate = blocks.get(code?.properties?.dataMdBlock)
        const block =
          candidate?.raw === prepared.originalRange(node.position)
            ? candidate
            : null
        return (
          <CodeBlock
            content={
              block?.content ?? textContent(code || node).replace(/\n$/, '')
            }
            language={
              block?.language ||
              code?.properties?.className
                ?.find((name) => name.startsWith('language-'))
                ?.slice(9) ||
              'text'
            }
            meta={block?.meta}
          />
        )
      },
      table({ node, children }) {
        return (
          <MarkdownTable raw={prepared.originalRange(node.position)}>
            {children}
          </MarkdownTable>
        )
      },
      a({ node: _node, href, children, ...props }) {
        return href ? (
          <a
            {...props}
            href={href}
            target={href.startsWith('#') ? undefined : '_blank'}
            rel="noopener noreferrer"
          >
            {children}
          </a>
        ) : (
          <span>{children}</span>
        )
      },
      img({ node: _node, src, alt, title }) {
        return src ? (
          <img
            src={src}
            alt={alt || ''}
            title={title}
            loading="lazy"
            decoding="async"
            referrerPolicy="no-referrer"
          />
        ) : (
          <span>{alt}</span>
        )
      },
      input({ checked }) {
        return (
          <input
            type="checkbox"
            checked={!!checked}
            disabled
            readOnly
            tabIndex={-1}
          />
        )
      },
      blockquote({ node, children }) {
        const alert = node.properties?.dataAlertType
        return (
          <blockquote
            className={alert ? 'md-callout md-callout-' + alert : undefined}
          >
            {alert && <p className="md-callout-label">{alert}</p>}
            {children}
          </blockquote>
        )
      },
    }
    return {
      components,
      remarkPlugins: [
        remarkGfm,
        remarkMath,
        sourceBlocks(prepared, blocks),
        remarkBreaks,
      ],
      // Sanitize all authored HTML before trusted, non-interactive math generation.
      rehypePlugins: [
        rehypeRaw,
        [rehypeSanitize, schema],
        localAnchors(prefix),
        ...(mathPlugin ? [[mathPlugin, mathOptions]] : []),
      ],
    }
  }, [prepared, prefix, mathPlugin])
  return (
    <div className="response-markdown" dir="auto">
      <Markdown {...configuration} urlTransform={safeUrl}>
        {prepared.source}
      </Markdown>
    </div>
  )
})
