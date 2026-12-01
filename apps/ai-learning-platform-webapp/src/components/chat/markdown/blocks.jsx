import { lazy, memo, Suspense } from 'react'
import CopyButton from '../CopyButton.jsx'

const HighlightedCode = lazy(() => import('./HighlightedCode.jsx'))

export const CodeBlock = memo(function CodeBlock({
  content,
  language = 'text',
  meta = '',
}) {
  const name = language.toLowerCase().slice(0, 40)
  const highlight =
    content.length <= 20000 &&
    !['text', 'plaintext', 'txt', 'none'].includes(name)
  const lines = content.split('\n').length
  const filename = /(?:^|\s)(?:title|filename)=["']([^"']{1,120})["']/.exec(
    meta,
  )?.[1]
  return (
    <div className="md-code-block" dir="ltr">
      <div className="md-code-header">
        <div className="md-code-caption">
          <span>{filename || name}</span>
          <span>
            {lines} {lines === 1 ? 'line' : 'lines'}
          </span>
        </div>
        <CopyButton
          text={content}
          label={
            name === 'text' || name === 'plaintext' ? 'Copy text' : 'Copy code'
          }
        />
      </div>
      <div
        className="md-code-scroll"
        tabIndex={0}
        role="region"
        aria-label={`${name} code`}
      >
        <div className="md-code-content">
          <div className="md-line-numbers" aria-hidden="true">
            {Array.from({ length: lines }, (_, index) => (
              <span key={index}>{index + 1}</span>
            ))}
          </div>
          <pre>
            <code className="hljs">
              {highlight ? (
                <Suspense fallback={content}>
                  <HighlightedCode content={content} language={name} />
                </Suspense>
              ) : (
                content
              )}
            </code>
          </pre>
        </div>
      </div>
    </div>
  )
})

export function MarkdownTable({ children, raw, ...props }) {
  return (
    <div className="md-table-block">
      {raw != null && (
        <CopyButton
          text={raw}
          label="Copy table as Markdown"
          className="md-table-copy"
        />
      )}
      <div
        className="md-table-scroll"
        role="region"
        aria-label="Response table"
        tabIndex={0}
      >
        <table {...props}>{children}</table>
      </div>
    </div>
  )
}
