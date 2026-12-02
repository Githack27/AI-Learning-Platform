import { useLayoutEffect, useRef } from 'react'

const symbols = [
  ['∈', 'belongs to'],
  ['∉', 'does not belong to'],
  ['ℕ', 'natural numbers'],
  ['ℤ', 'integers'],
  ['ℚ', 'rational numbers'],
  ['ℝ', 'real numbers'],
  ['∅', 'empty set'],
  ['∪', 'union'],
  ['∩', 'intersection'],
  ['⊂', 'proper subset'],
  ['⊆', 'subset or equal'],
  ['≠', 'not equal'],
  ['≤', 'less than or equal'],
  ['≥', 'greater than or equal'],
  ['×', 'multiply'],
  ['÷', 'divide'],
  ['√', 'square root'],
  ['π', 'pi'],
  ['²', 'squared'],
  ['³', 'cubed'],
  ['∞', 'infinity'],
  ['θ', 'theta'],
]

export default function HomeworkAnswerInput({
  id,
  reasoning,
  value,
  onChange,
  disabled,
}) {
  const input = useRef(null),
    caret = useRef(null)
  useLayoutEffect(() => {
    if (caret.current !== null) {
      input.current?.focus()
      input.current?.setSelectionRange(caret.current, caret.current)
      caret.current = null
    }
  }, [value])
  const insert = (symbol) => {
    const start = input.current.selectionStart ?? value.length
    const end = input.current.selectionEnd ?? start
    const next = value.slice(0, start) + symbol + value.slice(end)
    if (next.length > 4000) return
    caret.current = start + symbol.length
    onChange(next)
  }
  const Input = reasoning ? 'textarea' : 'input'
  return (
    <>
      <Input
        ref={input}
        id={id}
        {...(reasoning ? { rows: 5 } : { type: 'text' })}
        maxLength={4000}
        disabled={disabled}
        autoComplete="off"
        spellCheck={false}
        aria-describedby={id + '-help'}
        value={value}
        onChange={(event) => onChange(event.target.value)}
        placeholder={
          reasoning
            ? 'Explain your reasoning for this question only...'
            : "Enter this question's answer..."
        }
        className="w-full resize-y rounded-xl border border-slate-200 px-3.5 py-3 text-sm leading-7 outline-none focus:border-emerald-600 disabled:bg-slate-50"
      />
      <div
        role="group"
        aria-label="Insert a math symbol"
        className="mt-2 flex flex-wrap gap-1"
      >
        {symbols.map(([symbol, label]) => (
          <button
            key={symbol}
            type="button"
            disabled={disabled}
            title={label}
            aria-label={'Insert ' + label}
            onMouseDown={(event) => event.preventDefault()}
            onClick={() => insert(symbol)}
            className="min-h-8 min-w-8 rounded-md border border-slate-200 bg-slate-50 px-2 text-sm text-slate-700 hover:border-emerald-500 hover:bg-emerald-50 focus-visible:outline-2 focus-visible:outline-emerald-600"
          >
            {symbol}
          </button>
        ))}
      </div>
      <p
        id={id + '-help'}
        className="mt-2 text-[11px] leading-5 text-slate-500"
      >
        Tap a symbol to insert it at the cursor. You can also write words such
        as “belongs to”, “not in”, or “less than or equal to”.
      </p>
    </>
  )
}
