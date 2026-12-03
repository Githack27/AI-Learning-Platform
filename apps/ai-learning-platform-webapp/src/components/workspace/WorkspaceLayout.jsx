import { useCallback, useEffect, useRef, useState } from 'react'
import { Icon } from '../ui/Field.jsx'

const DEFAULT_SPLIT = 60
const MIN_SPLIT_PERCENT = 15
const MAX_SPLIT_PERCENT = 85
const MIN_PANE_PX = 240
const KEYBOARD_STEP = 5

function WorkspaceIcon({ name, size = 17 }) {
  const paths = {
    'chevron-right': <path d="m10 7 5 5-5 5" />,
    expand: (
      <>
        <path d="M14.5 5H19v4.5" />
        <path d="M19 5 14 10" />
        <path d="M9.5 19H5v-4.5" />
        <path d="M5 19l5-5" />
      </>
    ),
    minimize: (
      <>
        <path d="M14.5 5v4.5H19" />
        <path d="M19.5 4.5 14.5 9.5" />
        <path d="M5 14.5h4.5V19" />
        <path d="M4.5 19.5 9.5 14.5" />
      </>
    ),
    close: (
      <>
        <path d="m16.5 7.5-9 9" />
        <path d="m7.5 7.5 9 9" />
      </>
    ),
    'panel-right': (
      <>
        <rect x="3.5" y="4.5" width="17" height="15" rx="2.5" />
        <path d="M14.5 4.5v15" />
        <rect
          x="15"
          y="5.5"
          width="4.5"
          height="13"
          rx="1"
          fill="currentColor"
          fillOpacity="0.14"
          stroke="none"
        />
      </>
    ),
  }

  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.45"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      {paths[name]}
    </svg>
  )
}

function RestoreRightPill({ label, onClick }) {
  return (
    <button
      type="button"
      className="inline-flex h-8 min-w-9 items-center justify-center gap-1.5 rounded-lg border border-slate-200/90 bg-white px-3 text-[13px] font-medium text-slate-600 shadow-2xs transition-all hover:border-slate-300 hover:bg-slate-50 hover:text-slate-900 active:scale-[0.98]"
      onClick={onClick}
      aria-label={label ? `Restore ${label}` : 'Restore right section'}
      title={label ? `Restore ${label}` : 'Restore right section'}
    >
      <WorkspaceIcon name="panel-right" size={16} />
      {label ? <span>{label}</span> : null}
    </button>
  )
}

function WorkspaceSection({
  label,
  hidden,
  className = '',
  headerLeft = null,
  headerRight = null,
  children = null,
}) {
  return (
    <section
      className={`relative min-h-0 min-w-0 flex-col rounded-2xl border border-slate-200/85 bg-white shadow-[0_1px_4px_rgba(15,23,42,0.04)] ring-1 ring-slate-950/[0.02] ${
        hidden ? 'hidden' : 'flex'
      } ${className}`.trim()}
      aria-label={label}
      hidden={hidden}
    >
      <header className="relative z-5 flex h-12 shrink-0 items-center justify-between gap-2 rounded-t-[15px] border-b border-slate-100 bg-white px-3.5">
        <div className="flex min-w-0 items-center gap-1">{headerLeft}</div>
        <div className="flex shrink-0 items-center gap-1">{headerRight}</div>
      </header>
      <div
        data-section-body
        className="flex min-h-0 flex-1 flex-col overflow-auto rounded-b-[15px]"
      >
        {children}
      </div>
    </section>
  )
}

const iconButtonClass =
  'grid size-8 place-items-center rounded-lg text-slate-500 transition-colors hover:bg-slate-100 hover:text-slate-900 active:bg-slate-200/60'

/**
 * Single-layout two-section workspace shell with hover-activated bi-directional
 * resizing and right-section collapse, fullscreen/minimize, and reset controls.
 */
export default function WorkspaceLayout({
  onSignOut,
  busy = false,
  error = '',
  leftHeader = null,
  leftHeaderRight = null,
  revealRight = 0,
  leftContent = null,
  rightContent = null,
  leftLabel = 'Section 1',
  rightLabel = 'Section 2',
  rightTitle = '',
  rightHeader = null,
  minLeftPx = MIN_PANE_PX,
  minRightPx = MIN_PANE_PX,
}) {
  const [splitPercent, setSplitPercent] = useState(DEFAULT_SPLIT)
  const [viewMode, setViewMode] = useState('split')
  const [isDragging, setIsDragging] = useState(false)
  const panesRef = useRef(null)
  useEffect(() => {
    if (revealRight) setViewMode('split')
  }, [revealRight])

  const clampSplit = useCallback(
    (rawPercent, containerWidth) => {
      let min = MIN_SPLIT_PERCENT
      let max = MAX_SPLIT_PERCENT
      const totalMin = minLeftPx + minRightPx
      if (containerWidth > totalMin && totalMin > 0) {
        const leftPct = (minLeftPx / containerWidth) * 100
        const rightPct = 100 - (minRightPx / containerWidth) * 100
        min = Math.max(MIN_SPLIT_PERCENT, Math.min(48, leftPct))
        max = Math.min(MAX_SPLIT_PERCENT, Math.max(52, rightPct))
        if (min > max) {
          const share = (minLeftPx / totalMin) * 100
          min = share
          max = share
        }
      } else if (containerWidth > 0 && totalMin > 0) {
        const share = (minLeftPx / totalMin) * 100
        min = share
        max = share
      }
      const rounded = Math.round(rawPercent * 10) / 10
      const clamped = Math.min(max, Math.max(min, rounded))
      return Math.round(clamped * 10) / 10
    },
    [minLeftPx, minRightPx],
  )

  useEffect(() => {
    const el = panesRef.current
    if (!el || typeof ResizeObserver === 'undefined') return undefined
    const observer = new ResizeObserver((entries) => {
      const width = entries[0]?.contentRect?.width || 0
      if (width <= 640) return
      setSplitPercent((prev) => {
        const next = clampSplit(prev, width)
        return Math.abs(next - prev) > 0.05 ? next : prev
      })
    })
    observer.observe(el)
    return () => observer.disconnect()
  }, [clampSplit])

  const updateSplitFromClientX = useCallback(
    (clientX) => {
      const el = panesRef.current
      if (!el) return
      const rect = el.getBoundingClientRect()
      if (rect.width <= 0) return
      const raw = ((clientX - rect.left) / rect.width) * 100
      setSplitPercent(clampSplit(raw, rect.width))
    },
    [clampSplit],
  )

  useEffect(() => {
    if (!isDragging) return undefined

    const handleMove = (event) => {
      updateSplitFromClientX(event.clientX)
    }
    const handleUp = () => {
      setIsDragging(false)
    }

    window.addEventListener('pointermove', handleMove)
    window.addEventListener('pointerup', handleUp)
    window.addEventListener('pointercancel', handleUp)
    return () => {
      window.removeEventListener('pointermove', handleMove)
      window.removeEventListener('pointerup', handleUp)
      window.removeEventListener('pointercancel', handleUp)
    }
  }, [isDragging, updateSplitFromClientX])

  const resetDefaultSplit = () => {
    setSplitPercent(DEFAULT_SPLIT)
    setViewMode('split')
  }

  const handleSeparatorKeyDown = (event) => {
    const step = event.shiftKey ? KEYBOARD_STEP * 2 : KEYBOARD_STEP
    const width = panesRef.current?.getBoundingClientRect().width || 0
    if (event.key === 'ArrowLeft') {
      event.preventDefault()
      setSplitPercent((prev) => clampSplit(prev - step, width))
    } else if (event.key === 'ArrowRight') {
      event.preventDefault()
      setSplitPercent((prev) => clampSplit(prev + step, width))
    } else if (event.key === 'Home') {
      event.preventDefault()
      setSplitPercent(DEFAULT_SPLIT)
    }
  }

  const isSplit = viewMode === 'split'
  const isRightCollapsed = viewMode === 'right-collapsed'
  const isRightFullscreen = viewMode === 'right-fullscreen'
  const isResized = isSplit && Math.abs(splitPercent - DEFAULT_SPLIT) > 0.5

  const closeButton = (
    <button
      type="button"
      className={iconButtonClass}
      onClick={resetDefaultSplit}
      aria-label="Reset to default split view"
      title="Back to default 60-40 split"
    >
      <WorkspaceIcon name="close" />
    </button>
  )

  const leftHeaderControls = isRightCollapsed ? (
    <>
      <RestoreRightPill label={rightTitle} onClick={resetDefaultSplit} />
      {closeButton}
    </>
  ) : null

  const rightHeaderControls = (
    <>
      {(isSplit || isRightFullscreen) && (
        <>
          <button
            type="button"
            className={iconButtonClass}
            onClick={() => setViewMode('right-collapsed')}
            aria-label={`Collapse ${rightLabel}`}
            title={`Collapse ${rightLabel}`}
          >
            <WorkspaceIcon name="chevron-right" />
          </button>
          <button
            type="button"
            className={iconButtonClass}
            onClick={() =>
              setViewMode(isRightFullscreen ? 'split' : 'right-fullscreen')
            }
            aria-label={
              isRightFullscreen
                ? `Minimize ${rightLabel}`
                : `Expand ${rightLabel} to full screen`
            }
            title={
              isRightFullscreen ? 'Restore split view' : `Expand ${rightLabel}`
            }
          >
            <WorkspaceIcon name={isRightFullscreen ? 'minimize' : 'expand'} />
          </button>
        </>
      )}
      {(isResized || isRightFullscreen) && closeButton}
    </>
  )

  return (
    <div
      className={`flex h-svh min-h-[520px] flex-col overflow-hidden bg-canvas px-2 pb-2 sm:px-2.5 sm:pb-2.5 ${
        isDragging ? 'cursor-(--cursor-col-split) select-none' : ''
      }`}
      data-view-mode={viewMode}
    >
      <header className="flex h-12 shrink-0 items-center justify-between gap-3 px-1">
        <span
          className="font-display inline-flex items-center gap-2 text-[17px] font-semibold tracking-[-0.02em] text-slate-900"
          aria-label="AI Learning Platform"
        >
          <span className="grid size-7 place-items-center rounded-lg bg-mint text-[#163e39] shadow-2xs ring-1 ring-black/5">
            <Icon name="independent" size={17} />
          </span>
          <span>
            learn<span className="text-brand">.</span>
          </span>
        </span>
        <div className="flex items-center gap-3">
          {error && (
            <span
              role="alert"
              className="rounded-lg border border-rose-200 bg-rose-50 px-2.5 py-1 text-xs font-medium text-rose-700"
            >
              {error}
            </span>
          )}
          <button
            type="button"
            className="inline-flex h-8 items-center rounded-lg border border-slate-200/90 bg-white px-3.5 text-[13px] font-semibold text-slate-600 shadow-2xs transition-all hover:border-slate-300 hover:bg-slate-50 hover:text-slate-900 active:scale-[0.98] disabled:opacity-55"
            disabled={busy}
            onClick={onSignOut}
          >
            {busy ? 'Signing out...' : 'Sign out'}
          </button>
        </div>
      </header>

      <main
        ref={panesRef}
        className={`flex min-h-0 flex-1 items-stretch ${
          isSplit ? 'max-[640px]:flex-col max-[640px]:gap-2' : ''
        }`}
        style={{ '--left-pane-size': `${splitPercent}%` }}
      >
        <WorkspaceSection
          label={leftLabel}
          hidden={isRightFullscreen}
          className={
            isSplit
              ? 'z-2 max-[640px]:flex-1 min-[641px]:shrink-0 min-[641px]:grow-0 min-[641px]:basis-[calc(var(--left-pane-size,60%)-5px)]'
              : 'z-2 flex-1 basis-full'
          }
          headerLeft={leftHeader}
          headerRight={
            <>
              {leftHeaderControls}
              {leftHeaderRight}
            </>
          }
        >
          {leftContent}
        </WorkspaceSection>

        {isSplit && (
          <div
            role="separator"
            tabIndex={0}
            aria-orientation="vertical"
            aria-label="Resize sections"
            aria-valuemin={MIN_SPLIT_PERCENT}
            aria-valuemax={MAX_SPLIT_PERCENT}
            aria-valuenow={Math.round(splitPercent)}
            className="group relative z-1 flex w-2.5 shrink-0 cursor-(--cursor-col-split) touch-none items-stretch justify-center before:absolute before:inset-y-0 before:-inset-x-1 before:content-[''] focus:outline-none max-[640px]:hidden"
            title="Drag to resize sections (double-click to reset)"
            onPointerDown={(event) => {
              event.preventDefault()
              setIsDragging(true)
            }}
            onDoubleClick={resetDefaultSplit}
            onKeyDown={handleSeparatorKeyDown}
          >
            <span
              aria-hidden="true"
              className={`my-1.5 w-[1.5px] rounded-full transition-colors duration-150 ${
                isDragging
                  ? 'bg-[#5a6d96]'
                  : 'bg-transparent group-hover:bg-slate-400/80 group-focus-visible:bg-brand group-focus-visible:ring-2 group-focus-visible:ring-indigo-200'
              }`}
            />
          </div>
        )}

        <WorkspaceSection
          label={rightLabel}
          hidden={isRightCollapsed}
          className={isSplit ? 'z-1 flex-1' : 'z-2 flex-1 basis-full'}
          headerLeft={rightHeader}
          headerRight={rightHeaderControls}
        >
          {rightContent}
        </WorkspaceSection>
      </main>
    </div>
  )
}
