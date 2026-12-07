import { WorkspaceTiles } from '../pages/home/HomePage.jsx'
import { TEACHER_TILE_NAV_ITEMS } from '../pages/navItems.js'

export default function TeachingHome({ user, details, entries, onNavigate }) {
  const drafts = entries.filter((entry) => entry.kind !== 'time-table').length
  const lessons = entries.length - drafts
  const summaries = [
    { label: 'Drafts this session', count: drafts },
    { label: 'Weekly lessons', count: lessons, page: 'time-table' },
  ]

  return (
    <div className="@container w-full space-y-6 p-5 sm:p-8">
      <header className="rounded-2xl border border-indigo-100 bg-linear-to-br from-indigo-50 to-sky-50 px-5 py-6 sm:px-6">
        <h1 className="font-display text-2xl font-semibold tracking-tight text-slate-900">
          Teaching workspace
        </h1>
        <p className="mt-1 text-sm font-medium text-slate-700">
          {[user.first_name, user.last_name].filter(Boolean).join(' ')}
        </p>
        <p className="mt-1 text-sm text-slate-600">
          {[details?.subject, details?.board, details?.institution].filter(Boolean).join(' · ')}
        </p>
      </header>

      <WorkspaceTiles items={TEACHER_TILE_NAV_ITEMS} onNavigate={onNavigate} />

      <section aria-label="Teaching overview" className="grid gap-3 @lg:grid-cols-2">
        {summaries.map(({ label, count, page }) => (
          <div key={label} className="flex items-center justify-between gap-3 rounded-2xl border border-slate-200 bg-slate-50/70 p-4">
            <div>
              <p className="text-xs font-medium text-slate-600">{label}</p>
              <p className="mt-1 text-xl font-semibold tabular-nums text-slate-900">{count}</p>
            </div>
            {page && (
              <button type="button" onClick={() => onNavigate(page)} className="text-sm font-semibold text-brand hover:underline">
                View schedule
              </button>
            )}
          </div>
        ))}
      </section>
    </div>
  )
}
