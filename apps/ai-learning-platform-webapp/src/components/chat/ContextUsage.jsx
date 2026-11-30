import { useCallback, useRef, useState } from 'react'
import { api } from '../../lib/api.js'
import { ChevronDownIcon } from '../ui/Icons.jsx'
import { useDismissOnOutside } from '../ui/useDismissOnOutside.js'

export default function ContextUsage({
  usage,
  compacted,
  contextLimit = false,
  onCompact,
  busy,
}) {
  const [open, setOpen] = useState(false),
    [spend, setSpend] = useState(null),
    [error, setError] = useState(false)
  const rootRef = useRef(null)

  const close = useCallback(() => setOpen(false), [])
  useDismissOnOutside(open, close, [rootRef])

  const toggle = async () => {
    const next = !open
    setOpen(next)
    if (!next) return
    setError(false)
    try {
      setSpend(await api('/assistant/usage'))
    } catch {
      setError(true)
    }
  }
  const known = usage?.contextWindow && usage?.totalTokens != null,
    percent = known
      ? Math.min(100, (100 * usage.totalTokens) / usage.contextWindow)
      : null
  const limitReached = Boolean(
    contextLimit || (known && usage.totalTokens >= usage.contextWindow),
  )
  const canCompact = Boolean(onCompact && !compacted && limitReached && !busy)

  return (
    <div ref={rootRef} className="relative">
      <button
        type="button"
        aria-label="Context usage"
        aria-expanded={open}
        aria-haspopup="dialog"
        onClick={toggle}
        className="flex cursor-pointer items-center gap-1.5 py-2"
        title={
          known
            ? `${usage.totalTokens.toLocaleString()} / ${usage.contextWindow.toLocaleString()} tokens reported by LiteLLM`
            : 'LiteLLM context usage unavailable'
        }
      >
        <span
          role="progressbar"
          aria-label="Context used"
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={percent === null ? undefined : Math.round(percent)}
          className="h-1.5 w-28 overflow-hidden rounded-full bg-[#e1e1ed]"
        >
          <span
            className="block h-full rounded-full bg-[#8c86b8]"
            style={{ width: (percent || 0) + '%' }}
          />
        </span>
        <ChevronDownIcon
          className={`h-3.5 w-3.5 transition-transform duration-150 ${
            open
              ? 'rotate-180 text-brand'
              : 'text-slate-400 hover:text-slate-600'
          }`}
        />
      </button>
      {open && (
        <div
          role="dialog"
          aria-label="Context usage details"
          className="absolute bottom-full left-0 z-30 mb-2 w-[270px] rounded-lg border border-[#d3d0e8] bg-white p-3.5 text-[11px] shadow-[0_8px_30px_rgba(55,48,110,0.14)]"
        >
        <p className="mb-3 font-semibold text-slate-800">
          Your spend{' '}
          <span className="font-normal text-slate-400">· LiteLLM</span>
        </p>
        {spend?.available ? (
          spend.periods?.map((period) => (
            <div key={period.label} className="mb-3">
              <div className="flex justify-between gap-2">
                <span>{period.label}</span>
                <span>
                  ${period.spend.toFixed(4)}
                  {period.limit != null
                    ? ' of $' + period.limit.toFixed(2)
                    : ''}
                </span>
              </div>
              <div className="my-1 h-1 rounded bg-[#ebebf3]">
                {period.limit != null && (
                  <div
                    className="h-full rounded bg-sky-400"
                    style={{
                      width:
                        Math.min(100, (100 * period.spend) / period.limit) +
                        '%',
                    }}
                  />
                )}
              </div>
              <p className="text-[#8984ae]">
                Resets{' '}
                {new Date(period.resetsAt).toLocaleString('en-IN', {
                  month: 'short',
                  day: 'numeric',
                  hour: 'numeric',
                  minute: '2-digit',
                })}
              </p>
            </div>
          ))
        ) : (
          <p className="mb-3 text-slate-500">
            {error || spend
              ? 'Spend unavailable from LiteLLM.'
              : 'Loading spend…'}
          </p>
        )}
        <div className="border-t border-slate-100 pt-2 text-slate-600">
          {compacted
            ? 'Context compacted. Usage updates after your next reply.'
            : usage?.totalTokens != null
              ? `${usage.totalTokens.toLocaleString()}${usage.contextWindow ? ' / ' + usage.contextWindow.toLocaleString() : ' · limit unavailable'} tokens`
              : 'Context usage unavailable from LiteLLM.'}
        </div>
        {onCompact && (
          <button
            type="button"
            disabled={!canCompact}
            onClick={() => {
              setOpen(false)
              onCompact()
            }}
            title={
              !limitReached
                ? 'Available once the token limit is reached'
                : undefined
            }
            className="mt-3 font-semibold text-brand transition-colors hover:underline disabled:cursor-not-allowed disabled:text-slate-400 disabled:no-underline"
          >
            Compact conversation
          </button>
        )}
        </div>
      )}
    </div>
  )
}
