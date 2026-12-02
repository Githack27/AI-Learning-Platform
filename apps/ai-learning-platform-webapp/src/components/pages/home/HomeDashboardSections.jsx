import {
  clearUnsavedNote,
  createBlankNote,
  persistUnsavedNote,
} from '../notes/notesStorage.js'

const WEEK_SLOTS = [
  { key: 'mon', label: 'M' },
  { key: 'tue', label: 'T' },
  { key: 'wed', label: 'W' },
  { key: 'thu', label: 'T' },
  { key: 'fri', label: 'F' },
  { key: 'sat', label: 'S' },
  { key: 'sun', label: 'S' },
]

const PODIUM_RANKS = ['1st', '2nd', '3rd']

export function StudyCadenceStrip({ activeDays = [], todayKey = '' }) {
  const activeSet = new Set(activeDays)

  return (
    <div
      aria-label="Weekly study cadence"
      className="inline-flex items-center gap-3.5 rounded-full border border-slate-200 bg-white px-4 py-1.5"
    >
      <span className="text-[10.5px] font-semibold tracking-wider text-slate-500 uppercase">
        Cadence
      </span>
      <div className="flex items-end gap-2">
        {WEEK_SLOTS.map((slot) => {
          const active = activeSet.has(slot.key)
          const isToday = slot.key === todayKey
          return (
            <div
              key={slot.key}
              className="flex flex-col items-center gap-1"
              title={slot.key.toUpperCase()}
            >
              <span
                className={`flex h-4.5 w-2 items-end overflow-hidden rounded-full ${
                  isToday && !active
                    ? 'bg-slate-200 ring-1 ring-slate-400/80'
                    : 'bg-slate-100'
                }`}
              >
                <span
                  className={`block w-full rounded-full transition-all ${
                    active ? 'h-full bg-slate-900' : 'h-1.5 bg-slate-300'
                  }`}
                />
              </span>
              <span
                className={`text-[9px] leading-none font-semibold ${
                  isToday ? 'text-slate-900' : 'text-slate-400'
                }`}
              >
                {slot.label}
              </span>
            </div>
          )
        })}
      </div>
    </div>
  )
}

export function DailyPuzzleBanner({ visible, onOpenPuzzle }) {
  if (!visible) return null

  return (
    <aside
      aria-label="Daily puzzle active notification"
      className="flex flex-wrap items-center justify-between gap-3 rounded-xl bg-slate-900 px-4 py-3 text-white"
    >
      <div className="flex min-w-0 items-center gap-3">
        <span className="grid size-8 shrink-0 place-items-center rounded-lg bg-orange-500 text-white">
          <svg
            width="16"
            height="16"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
            aria-hidden="true"
          >
            <path d="M10 4a2 2 0 1 1 4 0v1h3.5A1.5 1.5 0 0 1 19 6.5V10h1a2 2 0 1 1 0 4h-1v3.5a1.5 1.5 0 0 1-1.5 1.5H14v-1a2 2 0 1 0-4 0v1H6.5A1.5 1.5 0 0 1 5 17.5V14H4a2 2 0 1 1 0-4h1V6.5A1.5 1.5 0 0 1 6.5 5H10V4Z" />
          </svg>
        </span>
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <span className="font-display text-xs font-semibold tracking-tight text-white">
              Daily Puzzle
            </span>
            <span className="inline-flex items-center gap-1 rounded-full bg-white/10 px-2 py-0.5 text-[10px] font-semibold text-orange-300">
              <span className="h-1.5 w-1.5 rounded-full bg-orange-400" />
              Active today
            </span>
          </div>
          <p className="mt-0.5 truncate text-[11.5px] text-slate-300">
            Daily challenge is live
          </p>
        </div>
      </div>

      <button
        type="button"
        onClick={onOpenPuzzle}
        className="shrink-0 rounded-lg bg-white px-3 py-1.5 text-xs font-semibold text-slate-900 transition hover:bg-orange-500 hover:text-white"
      >
        Solve puzzle
      </button>
    </aside>
  )
}

export function QuizLeaderboardBanner({ leaderboard = null }) {
  const topEntries = leaderboard?.entries ?? []
  const cohortScope = leaderboard?.scopeLabel || 'Same class · Same board'

  return (
    <section
      aria-label="Global quiz leaderboard"
      className="@container overflow-hidden rounded-xl border border-slate-200 bg-brand-navy text-white"
    >
      <div className="flex flex-col gap-3 px-4 py-3 sm:px-5 @xl:flex-row @xl:items-center @xl:justify-between">
        <div className="flex min-w-0 items-center gap-3">
          <span className="grid size-8 shrink-0 place-items-center rounded-lg bg-blue-600 text-white">
            <svg
              width="16"
              height="16"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
              aria-hidden="true"
            >
              <path d="M13 3 5.5 13.5H12L11 21l7.5-10.5H12L13 3Z" />
            </svg>
          </span>
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="font-display text-[13px] font-semibold text-white">
                Global Quiz Leaderboard
              </h2>
              <span className="rounded bg-white/10 px-2 py-0.5 text-[10px] font-semibold text-blue-200">
                {cohortScope}
              </span>
            </div>
            <p className="mt-0.5 text-[11px] text-slate-300">
              Shared rankings for learners in the same class and board
            </p>
          </div>
        </div>

        <div className="grid grid-cols-4 divide-x divide-white/10 rounded-lg border border-white/10 bg-white/5">
          {PODIUM_RANKS.map((rank, index) => {
            const entry = topEntries[index]
            return (
              <div
                key={rank}
                className="min-w-0 px-2.5 py-1.5 text-center sm:px-3.5"
              >
                <span className="block text-[9.5px] font-semibold tracking-wider text-slate-400 uppercase">
                  {rank}
                </span>
                <span className="mt-0.5 block truncate font-mono text-xs font-semibold text-white">
                  {entry ? entry.label : '—'}
                </span>
              </div>
            )
          })}
          <div className="min-w-0 bg-blue-600/30 px-2.5 py-1.5 text-center sm:px-3.5">
            <span className="block text-[9.5px] font-semibold tracking-wider text-blue-200 uppercase">
              You
            </span>
            <span className="mt-0.5 block truncate font-mono text-xs font-semibold text-white">
              {leaderboard?.userRank ?? '—'}
            </span>
          </div>
        </div>
      </div>
    </section>
  )
}

function PanelHeader({ dotClass, title, count, actionLabel, onAction }) {
  return (
    <div className="flex items-center justify-between gap-2 border-b border-slate-100 pb-2.5">
      <div className="flex min-w-0 items-center gap-2">
        <span className={`h-2 w-2 shrink-0 rounded-full ${dotClass}`} />
        <h3 className="truncate text-xs font-semibold text-slate-900">
          {title}
        </h3>
        {count > 0 && (
          <span className="rounded bg-slate-100 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-slate-700 tabular-nums">
            {count}
          </span>
        )}
      </div>
      {actionLabel && onAction && (
        <button
          type="button"
          onClick={onAction}
          className="shrink-0 text-[11px] font-semibold text-slate-600 transition hover:text-slate-900"
        >
          {actionLabel}
        </button>
      )}
    </div>
  )
}

export function DashboardActivityDock({
  userId,
  pendingTasks = [],
  pendingAssessments = [],
  unsavedNote = null,
  upcomingMeetings = [],
  pendingReplies = [],
  onOpenTasks,
  onOpenAssessments,
  onOpenNotes,
  onOpenMeetings,
  onOpenReplies,
}) {
  const visibleTasks = pendingTasks.slice(0, 4)
  const visibleAssessments = pendingAssessments.slice(0, 4)
  const draftContent = unsavedNote?.content ?? ''
  const draftTitle = unsavedNote?.title ?? ''

  function handleDraftChange(field, value) {
    const base = unsavedNote ?? createBlankNote()
    persistUnsavedNote({ ...base, [field]: value }, userId)
  }

  return (
    <section
      aria-label="Pending work, unsaved notes, meetings, and assistant questions"
      className="@container flex flex-1 flex-col divide-y divide-slate-200 overflow-hidden rounded-2xl border border-slate-200 bg-white"
    >
      <div className="grid flex-1 grid-cols-1 divide-y divide-slate-200 @lg:grid-cols-3 @lg:divide-x @lg:divide-y-0">
        <div className="flex min-h-[150px] flex-col justify-between p-4">
          <div>
            <PanelHeader
              dotClass="bg-emerald-600"
              title="Pending Tasks"
              count={pendingTasks.length}
              actionLabel="Tasks"
              onAction={onOpenTasks}
            />
            {visibleTasks.length === 0 ? (
              <p className="mt-3 text-xs text-slate-400">No pending tasks</p>
            ) : (
              <ul className="mt-2 divide-y divide-slate-100">
                {visibleTasks.map((task) => (
                  <li key={task.id}>
                    <button
                      type="button"
                      onClick={onOpenTasks}
                      className="flex w-full items-center justify-between gap-2 py-2 text-left text-xs transition hover:text-emerald-700"
                    >
                      <span className="truncate font-medium text-slate-800">
                        {task.title}
                      </span>
                      <span className="shrink-0 text-[10.5px] font-medium text-slate-400">
                        {task.isPastDue ? 'Past due' : task.subject}
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>
          {pendingTasks.length > visibleTasks.length && onOpenTasks && (
            <button
              type="button"
              onClick={onOpenTasks}
              className="mt-2 self-start text-[11px] font-semibold text-emerald-700 hover:underline"
            >
              +{pendingTasks.length - visibleTasks.length} more
            </button>
          )}
        </div>

        <div className="flex min-h-[150px] flex-col justify-between p-4">
          <div>
            <PanelHeader
              dotClass="bg-teal-600"
              title="Pending Assessments"
              count={pendingAssessments.length}
              actionLabel="Assessments"
              onAction={onOpenAssessments}
            />
            {visibleAssessments.length === 0 ? (
              <p className="mt-3 text-xs text-slate-400">
                No pending assessments
              </p>
            ) : (
              <ul className="mt-2 divide-y divide-slate-100">
                {visibleAssessments.map((assessment) => (
                  <li key={assessment.id}>
                    <button
                      type="button"
                      onClick={onOpenAssessments}
                      className="flex w-full items-center justify-between gap-2 py-2 text-left text-xs transition hover:text-teal-700"
                    >
                      <span className="truncate font-medium text-slate-800">
                        {assessment.title}
                      </span>
                      <span className="shrink-0 font-mono text-[10.5px] text-slate-400">
                        {assessment.dueLabel || assessment.status}
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>
          {pendingAssessments.length > visibleAssessments.length &&
            onOpenAssessments && (
              <button
                type="button"
                onClick={onOpenAssessments}
                className="mt-2 self-start text-[11px] font-semibold text-teal-700 hover:underline"
              >
                +{pendingAssessments.length - visibleAssessments.length} more
              </button>
            )}
        </div>

        <div className="flex min-h-[150px] flex-col justify-between bg-[#fffef9] p-4">
          <div className="flex flex-1 flex-col">
            <PanelHeader
              dotClass="bg-amber-600"
              title="Unsaved Notes"
              count={unsavedNote ? 1 : 0}
              actionLabel="Open Notes"
              onAction={onOpenNotes}
            />
            <input
              type="text"
              value={draftTitle}
              onChange={(event) =>
                handleDraftChange('title', event.target.value)
              }
              placeholder="Title"
              aria-label="Unsaved note title"
              className="mt-2.5 w-full border-b border-amber-200/70 bg-transparent pb-1 text-xs font-semibold text-slate-800 placeholder:text-slate-400 focus:border-amber-500 focus:outline-none"
            />
            <textarea
              rows={3}
              value={draftContent}
              onChange={(event) =>
                handleDraftChange('content', event.target.value)
              }
              placeholder="Scratchpad synced to Notes..."
              aria-label="Unsaved note scratchpad"
              className="mt-2 min-h-[68px] w-full flex-1 resize-none bg-transparent text-xs leading-relaxed text-slate-700 placeholder:text-slate-400 focus:outline-none"
            />
          </div>

          {unsavedNote && (
            <div className="mt-2 flex items-center justify-between border-t border-amber-200/60 pt-2 text-[11px]">
              <button
                type="button"
                onClick={() => clearUnsavedNote(userId)}
                className="font-medium text-slate-500 hover:text-slate-900"
              >
                Discard
              </button>
              <button
                type="button"
                onClick={onOpenNotes}
                className="font-semibold text-amber-800 hover:underline"
              >
                Save in Notes
              </button>
            </div>
          )}
        </div>
      </div>

      <div className="grid flex-1 grid-cols-1 divide-y divide-slate-200 @lg:grid-cols-2 @lg:divide-x @lg:divide-y-0">
        <div className="flex min-h-[130px] flex-col justify-between p-4">
          <div>
            <PanelHeader
              dotClass="bg-cyan-600"
              title="Upcoming Meetings"
              count={upcomingMeetings.length}
              actionLabel={upcomingMeetings.length > 0 ? 'View' : undefined}
              onAction={onOpenMeetings}
            />
            {upcomingMeetings.length === 0 ? (
              <p className="mt-3 text-xs text-slate-400">
                No upcoming meetings scheduled
              </p>
            ) : (
              <ul className="mt-2 divide-y divide-slate-100">
                {upcomingMeetings.map((meeting) => (
                  <li
                    key={meeting.id}
                    className="flex items-center justify-between gap-3 py-2 text-xs"
                  >
                    <span className="truncate font-medium text-slate-800">
                      {meeting.title}
                    </span>
                    <span className="shrink-0 font-mono text-[11px] text-slate-500">
                      {meeting.time}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>

        <div className="flex min-h-[130px] flex-col justify-between p-4">
          <div>
            <PanelHeader
              dotClass="bg-brand"
              title="Agent Questions · Pending Reply"
              count={pendingReplies.length}
              actionLabel={pendingReplies.length > 0 ? 'Reply' : undefined}
              onAction={
                onOpenReplies
                  ? () => onOpenReplies(pendingReplies[0])
                  : undefined
              }
            />
            {pendingReplies.length === 0 ? (
              <p className="mt-3 text-xs text-slate-400">
                No pending questions from your assistant
              </p>
            ) : (
              <ul className="mt-2 divide-y divide-slate-100">
                {pendingReplies.map((item) => (
                  <li
                    key={item.id}
                    className="flex items-center justify-between gap-3 py-2 text-xs"
                  >
                    <span className="truncate font-medium text-slate-800">
                      {item.prompt}
                    </span>
                    {onOpenReplies && (
                      <button
                        type="button"
                        onClick={() => onOpenReplies(item)}
                        className="shrink-0 text-[11px] font-semibold text-brand hover:underline"
                      >
                        Answer
                      </button>
                    )}
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>
      </div>
    </section>
  )
}
