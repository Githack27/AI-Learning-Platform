import { useEffect, useRef, useState } from 'react'
import { CheckIcon, CopyIcon } from '../ui/Icons.jsx'

async function copyText(text) {
  if (navigator.clipboard?.writeText) {
    await navigator.clipboard.writeText(text)
    return
  }
  // Clipboard API is unavailable in some embedded or non-secure browsers.
  const focused = document.activeElement
  const selection = window.getSelection()
  const ranges = selection
    ? Array.from({ length: selection.rangeCount }, (_, i) =>
        selection.getRangeAt(i).cloneRange(),
      )
    : []
  const textarea = document.createElement('textarea')
  textarea.value = text
  textarea.readOnly = true
  textarea.style.cssText = 'position:fixed;left:-9999px;top:0;opacity:0'
  document.body.appendChild(textarea)
  try {
    textarea.select()
    if (!document.execCommand('copy')) throw new Error('Clipboard unavailable')
  } finally {
    textarea.remove()
    focused?.focus?.({ preventScroll: true })
    if (selection) {
      selection.removeAllRanges()
      for (const range of ranges) selection.addRange(range)
    }
  }
}

export default function CopyButton({ text, label = 'Copy', className = '' }) {
  const [status, setStatus] = useState('idle')
  const timer = useRef(null)
  useEffect(() => () => clearTimeout(timer.current), [])
  const copy = async () => {
    try {
      await copyText(text)
      setStatus('copied')
    } catch {
      setStatus('failed')
    }
    clearTimeout(timer.current)
    timer.current = setTimeout(() => setStatus('idle'), 2000)
  }
  const title =
    status === 'copied'
      ? 'Copied'
      : status === 'failed'
        ? 'Copy failed. Select and copy the text manually.'
        : label
  return (
    <button
      type="button"
      aria-label={title}
      title={title}
      onClick={copy}
      className={`md-copy-button inline-grid size-6.5 shrink-0 place-items-center rounded-md border-0 bg-transparent text-slate-400 transition-colors hover:bg-slate-100 hover:text-slate-700 ${className}`}
    >
      {status === 'copied' ? (
        <CheckIcon className="h-3.5 w-3.5 text-emerald-600" />
      ) : (
        <CopyIcon className="h-3.5 w-3.5" />
      )}
      <span className="sr-only" role="status">
        {status === 'copied'
          ? 'Copied to clipboard'
          : status === 'failed'
            ? 'Unable to copy to clipboard'
            : ''}
      </span>
    </button>
  )
}
