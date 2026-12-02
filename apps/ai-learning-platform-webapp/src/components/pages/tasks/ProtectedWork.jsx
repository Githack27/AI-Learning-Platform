import { useEffect, useRef, useState } from 'react'
import './protected-work.css'

// Browser deterrents only. OS screenshots, cameras and developer tools cannot be blocked by a website.
export default function ProtectedWork({ children }) {
  const [shield, setShield] = useState(false)
  const timer = useRef(null)
  const root = useRef(null)
  useEffect(() => {
    document.body.dataset.protectedAssessment = 'true'
    const blur = () => setShield(true),
      focus = () => setShield(document.visibilityState !== 'visible')
    const clipboard = (event) => {
      const selection = window.getSelection()
      if (
        root.current?.contains(document.activeElement) ||
        (selection?.rangeCount &&
          root.current &&
          selection.getRangeAt(0).intersectsNode(root.current))
      )
        event.preventDefault()
    }
    const key = (event) => {
      if (
        event.key === 'PrintScreen' ||
        ((event.metaKey || event.ctrlKey) &&
          event.shiftKey &&
          ['s', '3', '4', '5'].includes(event.key.toLowerCase()))
      ) {
        event.preventDefault()
        setShield(true)
        clearTimeout(timer.current)
        timer.current = setTimeout(focus, 1800)
      }
      if (
        (event.metaKey || event.ctrlKey) &&
        ['p', 's'].includes(event.key.toLowerCase())
      )
        event.preventDefault()
    }
    window.addEventListener('blur', blur)
    window.addEventListener('focus', focus)
    document.addEventListener('visibilitychange', focus)
    window.addEventListener('keydown', key, true)
    document.addEventListener('copy', clipboard, true)
    document.addEventListener('cut', clipboard, true)
    return () => {
      delete document.body.dataset.protectedAssessment
      clearTimeout(timer.current)
      window.removeEventListener('blur', blur)
      window.removeEventListener('focus', focus)
      document.removeEventListener('visibilitychange', focus)
      window.removeEventListener('keydown', key, true)
      document.removeEventListener('copy', clipboard, true)
      document.removeEventListener('cut', clipboard, true)
    }
  }, [])
  const prevent = (event) => event.preventDefault()
  return (
    <div
      ref={root}
      className="relative min-h-48"
      onCopyCapture={prevent}
      onCutCapture={prevent}
      onPasteCapture={prevent}
      onContextMenu={prevent}
      onDragStart={prevent}
      onDrop={prevent}
    >
      <div
        className={`protected-work select-none ${shield ? 'invisible' : ''}`}
        aria-hidden={shield || undefined}
      >
        {children}
      </div>
      {shield && (
        <div
          className="absolute inset-0 flex items-center justify-center rounded-2xl border border-slate-200 bg-white p-8 text-center text-sm text-slate-600"
          role="status"
        >
          Return to this window to continue your homework.
        </div>
      )}
    </div>
  )
}
