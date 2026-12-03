export default function CodeConsolePane({
  output,
  running = false,
  checking = false,
  stdin = '',
  showInput = true,
  onStdinChange,
  onNavigateDiagnostic,
  isDark = true,
  onClearOutput,
}) {
  const hasOutput = Boolean(output?.text || output?.error)

  return (
    <section
      aria-label="Execution output"
      className={`flex min-h-[150px] flex-col border-t @3xl:min-h-0 @3xl:border-t-0 @3xl:border-l ${
        isDark
          ? 'border-slate-800 bg-[#181818]'
          : 'border-slate-200 bg-slate-50/70'
      }`}
    >
      <div
        className={`flex items-center justify-between border-b px-4 py-2.5 ${
          isDark ? 'border-slate-800/80' : 'border-slate-200'
        }`}
      >
        <div className="flex items-center gap-2">
          <span
            className={`h-2 w-2 rounded-full ${
              running || checking
                ? 'bg-amber-400'
                : output?.error
                  ? 'bg-rose-500'
                  : output?.text
                    ? 'bg-emerald-500'
                    : isDark
                      ? 'bg-slate-600'
                      : 'bg-slate-300'
            }`}
          />
          <span
            className={`font-mono text-[11px] font-semibold tracking-wider uppercase ${
              isDark ? 'text-slate-400' : 'text-slate-500'
            }`}
          >
            Output
          </span>
        </div>

        {hasOutput && onClearOutput && (
          <button
            type="button"
            onClick={onClearOutput}
            className={`text-[11px] font-medium transition ${
              isDark
                ? 'text-slate-500 hover:text-slate-200'
                : 'text-slate-500 hover:text-slate-900'
            }`}
          >
            Clear
          </button>
        )}
      </div>

      {showInput && <details
        className={`border-b px-4 py-2 text-xs ${isDark ? 'border-slate-800 text-slate-400' : 'border-slate-200 text-slate-500'}`}
      >
        <summary className="cursor-pointer">Program input (stdin)</summary>
        <textarea
          aria-label="Program input"
          value={stdin}
          onChange={(event) => onStdinChange?.(event.target.value)}
          maxLength={16384}
          rows={3}
          placeholder="Input supplied before your program runs"
          className={`mt-2 w-full resize-y rounded border p-2 font-mono text-xs ${isDark ? 'border-slate-700 bg-slate-900 text-white' : 'border-slate-200 bg-white text-slate-900'}`}
        />
      </details>}

      <div className="flex-1 overflow-auto p-4 font-mono text-xs leading-relaxed">
        {running || checking ? (
          <p className={isDark ? 'text-slate-400' : 'text-slate-500'}>
            {checking
              ? 'Checking syntax and types...'
              : 'Compiling and running...'}
          </p>
        ) : (
          <>
            {output?.phase && (
              <p className="mb-3 text-[11px] text-slate-500">
                {output.phase} · {output.durationMs ?? 0} ms
                {output.exitCode != null ? ` · exit ${output.exitCode}` : ''}
              </p>
            )}
            {output?.text && (
              <pre
                className={`m-0 whitespace-pre-wrap ${isDark ? 'text-slate-200' : 'text-slate-800'}`}
              >
                {output.text}
              </pre>
            )}
            {output?.error && (
              <pre
                className={`mt-3 whitespace-pre-wrap ${isDark ? 'text-rose-400' : 'text-rose-700'}`}
              >
                {output.error}
              </pre>
            )}
            {output?.diagnostics?.length > 0 && (
              <ul className="mt-4 space-y-2">
                {output.diagnostics.map((item, index) => (
                  <li key={index}>
                    <button
                      type="button"
                      onClick={() => onNavigateDiagnostic?.(item)}
                      className={`text-left underline decoration-dotted ${item.severity === 'warning' ? 'text-amber-600' : 'text-rose-500'}`}
                    >
                      Line {item.line}, column {item.column}: {item.message}
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </>
        )}
      </div>
    </section>
  )
}
