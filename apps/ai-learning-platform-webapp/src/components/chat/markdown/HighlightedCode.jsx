import { memo, useMemo } from 'react'
import { common, createLowlight } from 'lowlight'

const highlighter = createLowlight(common)
const aliases = {
  sh: 'bash',
  shell: 'bash',
  zsh: 'bash',
  console: 'bash',
  js: 'javascript',
  jsx: 'javascript',
  ts: 'typescript',
  tsx: 'typescript',
  py: 'python',
  yml: 'yaml',
  html: 'xml',
  cs: 'csharp',
  md: 'markdown',
  ps1: 'powershell',
}
function syntaxNode(node, key) {
  if (node.type === 'text') return node.value
  // Lowlight generates spans and text only; never interpret code as HTML.
  return (
    <span key={key} className={node.properties?.className?.join(' ')}>
      {node.children?.map((child, index) =>
        syntaxNode(child, key + '-' + index),
      )}
    </span>
  )
}
export default memo(function HighlightedCode({ content, language }) {
  return useMemo(() => {
    const grammar = aliases[language] || language
    if (content.length > 20000 || !highlighter.registered(grammar))
      return content
    try {
      return highlighter
        .highlight(grammar, content)
        .children.map((node, index) => syntaxNode(node, String(index)))
    } catch {
      return content
    }
  }, [content, language])
})
