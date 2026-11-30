import { useEffect, useRef } from 'react'

/**
 * Dismisses an open dropdown/popover on any pointer click or focus move outside
 * its registered container refs, and optionally on Escape key press.
 */
export function useDismissOnOutside(
  open,
  onDismiss,
  containerRefs,
  { escape = true } = {},
) {
  const latestRef = useRef({ onDismiss, containerRefs, escape })

  useEffect(() => {
    latestRef.current = { onDismiss, containerRefs, escape }
  })

  useEffect(() => {
    if (!open) return undefined

    const isInside = (target) =>
      latestRef.current.containerRefs.some((ref) =>
        ref.current?.contains(target),
      )

    const handleOutsidePointer = (event) => {
      if (!isInside(event.target)) {
        latestRef.current.onDismiss()
      }
    }

    const handleFocusIn = (event) => {
      if (!isInside(event.target)) {
        latestRef.current.onDismiss()
      }
    }

    const handleKeyDown = (event) => {
      if (latestRef.current.escape && event.key === 'Escape') {
        latestRef.current.onDismiss()
      }
    }

    document.addEventListener('pointerdown', handleOutsidePointer, true)
    document.addEventListener('mousedown', handleOutsidePointer, true)
    document.addEventListener('focusin', handleFocusIn, true)
    document.addEventListener('keydown', handleKeyDown)
    return () => {
      document.removeEventListener('pointerdown', handleOutsidePointer, true)
      document.removeEventListener('mousedown', handleOutsidePointer, true)
      document.removeEventListener('focusin', handleFocusIn, true)
      document.removeEventListener('keydown', handleKeyDown)
    }
  }, [open])
}
