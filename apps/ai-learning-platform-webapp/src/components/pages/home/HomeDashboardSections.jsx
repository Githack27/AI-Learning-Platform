import { useState } from 'react'
import {
  clearUnsavedNote,
  createBlankNote,
  persistUnsavedNote,
} from '../notes/notesStorage.js'
import { buildEmptyActivityWeek } from './useHomeDashboard.js'

const PODIUM_RANKS = ['1st', '2nd', '3rd']

const ACTIVITY_CATEGORIES = [
  { key: 'chat', label: 'Chat', pageId: null },
  { key: 'puzzle', label: 'Puzzle', pageId: 'daily-puzzle' },
]

function formatDayChipLabel(dayKey, isToday) {
  if (isToday) return 'Today'
  const parsed = new Date(`${dayKey}T00:00:00Z`)
  if (Number.isNaN(parsed.getTime())) return dayKey
  return new Intl.DateTimeFormat('en-GB', {
    timeZone: 'UTC',
    weekday: 'short',
    day: 'numeric',
    month: 'short',
  }).format(parsed)
}

function SectionBadgeIcon({ kind }) {
  const paths = {
    tasks: (
      <>
        <rect x="5" y="4" width="14" height="16" rx="2.5" />
        <path d="m8.5 11 2 2 4.5-4.5" />
        <path d="M8.5 16h7" />
      </>
    ),
    assessments: <path d="M5 19V11M10 19V7M15 19v-5M20 19V5" />,
    notes: (
      <>
        <path d="M14 4H6.5A1.5 1.5 0 0 0 5 5.5v13A1.5 1.5 0 0 0 6.5 20h11a1.5 1.5 0 0 0 1.5-1.5V9l-5-5Z" />
        <path d="M14 4v5h5" />
      </>
    ),
    meetings: (
      <>
        <rect x="3.5" y="6.5" width="12.5" height="11" rx="2" />
        <path d="m16 10 4.5-2.5v9L16 14v-4Z" />
      </>
    ),
    assistant: (
      <path d="M5 6.5A2.5 2.5 0 0 1 7.5 4h9A2.5 2.5 0 0 1 19 6.5v6.5A2.5 2.5 0 0 1 16.5 15.5h-5.8L7 19v-3.5A2.5 2.5 0 0 1 5 13V6.5Z" />
    ),
    check: <path d="m6 12.5 4 4 8-8" />,
  }

  return (
    <svg
      width="14"
      height="14"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.9"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      {paths[kind]}
    </svg>
  )
}

export function ActivityTracker({ activity, onNavigate }) {
  const hasActivity = Boolean(activity && Array.isArray(activity.week))
  const week = hasActivity ? activity.week : buildEmptyActivityWeek().week
  const todayEntry = week.find((item) => item.isToday) || week[0] || null
  const [pickedDate, setPickedDate] = useState(null)
  const selectedDay =
    week.find((item) => item.date === pickedDate) || todayEntry

  const streakDays = activity?.streakDays || 0
  const activeWeekCount = activity?.activeDaysThisWeek || 0

  return (
    <section
      aria-label="Daily activity tracker"
      className="w-full min-w-0 rounded-2xl border border-slate-200/85 bg-white px-3.5 py-3 shadow-[0_1px_4px_rgba(15,23,42,0.03)] sm:px-4 @3xl:w-auto @3xl:max-w-full"
    >
      <div className="flex flex-wrap items-center justify-between gap-2.5 sm:gap-3">
        <div className="flex items-center gap-2">
          <h2 className="font-display text-xs font-semibold tracking-tight text-slate-900">
            Activity Tracker
          </h2>
          {hasActivity ? (
            <span
              className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10.5px] font-semibold tabular-nums ${
                streakDays > 0
                  ? 'bg-emerald-50 text-emerald-700'
                  : 'bg-slate-100 text-slate-600'
              }`}
            >
              {streakDays > 0
                ? `${streakDays}d streak`
                : `${activeWeekCount}/7 days`}
            </span>
          ) : (
            <span
              aria-label="Loading activity"
              className="inline-block h-4.5 w-14 animate-pulse rounded-full bg-slate-100"
            />
          )}
        </div>

        <div
          className="grid w-full grid-cols-7 justify-items-center gap-1 @xl:flex @xl:w-auto @xl:items-center @xl:gap-1.5"
          role="group"
          aria-label="This week"
        >
          {week.map((day) => {
            const isSelected = selectedDay?.date === day.date
            return (
              <button
                key={day.date}
                type="button"
                onClick={() => setPickedDate(day.date)}
                aria-pressed={isSelected}
                aria-label={`${day.weekday} ${day.date}${day.active ? ', active' : ''}`}
                title={`${day.weekday} · ${day.date}${day.active ? ` (${day.count} logged)` : ''}`}
                className={`flex w-fit max-w-full min-w-0 flex-col items-center gap-1 rounded-lg px-1 py-0.5 transition-colors ${
                  isSelected ? 'bg-slate-100/90' : 'hover:bg-slate-50'
                }`}
              >
                <span
                  className={`grid size-6 max-w-full place-items-center rounded-lg border text-[10px] font-semibold transition-colors ${
                    day.active
                      ? 'border-emerald-600 bg-emerald-600 text-white'
                      : 'border-slate-200 bg-slate-50 text-slate-400'
                  }`}
                >
                  {day.active ? <SectionBadgeIcon kind="check" /> : null}
                </span>
                <span
                  className={`text-[10px] leading-none font-semibold ${
                    isSelected ? 'text-slate-900' : 'text-slate-400'
                  }`}
                >
                  {day.shortLabel}
                </span>
              </button>
            )
          })}
        </div>
      </div>

      {selectedDay && (
        <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-2">
          <span className="text-[11px] font-medium text-slate-500">
            {formatDayChipLabel(selectedDay.date, selectedDay.isToday)}
          </span>
          <div className="flex flex-wrap items-center gap-1.5">
            {ACTIVITY_CATEGORIES.map((category) => {
              const count = selectedDay.categories?.[category.key] || 0
              const done = count > 0
              const canJump =
                selectedDay.isToday && category.pageId && onNavigate
              const chipClass = `inline-flex items-center gap-1 rounded-md border px-2 py-0.5 text-[10.5px] font-medium transition-colors ${
                done
                  ? 'border-emerald-200/85 bg-emerald-50/90 text-emerald-700'
                  : canJump
                    ? 'border-slate-200/90 bg-slate-50 text-slate-600 hover:border-brand/40 hover:bg-indigo-50/60 hover:text-brand-deep'
                    : 'border-slate-200/75 bg-slate-50/70 text-slate-400'
              }`

              if (canJump) {
                return (
                  <button
                    key={category.key}
                    type="button"
                    onClick={() => onNavigate(category.pageId)}
                    className={chipClass}
                  >
                    {done && <SectionBadgeIcon kind="check" />}
                    <span>
                      {category.label}
                      {done && count > 1 ? ` · ${count}` : ''}
                    </span>
                  </button>
                )
              }

              return (
                <span key={category.key} className={chipClass}>
                  {done && <SectionBadgeIcon kind="check" />}
                  <span>
                    {category.label}
                    {done && count > 1 ? ` · ${count}` : ''}
                  </span>
                </span>
              )
            })}
          </div>
        </div>
      )}
    </section>
  )
}

export function DailyPuzzleBanner({ visible, onOpenPuzzle }) {
  if (!visible) return null

  return (
    <aside
      aria-label="Daily puzzle active notification"
      className="flex flex-wrap items-center justify-between gap-3 rounded-2xl bg-slate-900 px-4 py-3 text-white shadow-xs"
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
  const cohortScope = leaderboard?.scopeLabel || 'Live results'

  return (
    <section
      aria-label="Global quiz leaderboard"
      className="@container overflow-hidden rounded-2xl bg-brand-navy text-white shadow-[0_2px_10px_rgba(17,34,64,0.12)]"
    >
      <div className="flex flex-col gap-3 px-4 py-3.5 sm:px-5 @xl:flex-row @xl:items-center @xl:justify-between">
        <div className="flex min-w-0 items-center gap-3">
          <span className="grid size-8.5 shrink-0 place-items-center rounded-xl bg-blue-600 text-white">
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
              <h2 className="font-display text-[13.5px] font-semibold text-white">
                Global Quiz Leaderboard
              </h2>
              <span className="rounded-md bg-white/10 px-2 py-0.5 text-[10px] font-semibold text-blue-200">
                {cohortScope}
              </span>
            </div>
            <p className="mt-0.5 text-[11.5px] text-slate-300">
              Results publish as processed, within a target of 10 minutes
            </p>
          </div>
        </div>

        <div className="grid grid-cols-4 divide-x divide-white/10 rounded-xl border border-white/10 bg-white/5">
          {PODIUM_RANKS.map((rank, index) => {
            const entry = topEntries[index]
            return (
              <div
                key={rank}
                className="min-w-0 px-2.5 py-2 text-center sm:px-3.5"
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
          <div className="min-w-0 rounded-r-xl bg-blue-600/35 px-2.5 py-2 text-center sm:px-3.5">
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

function CardHeader({
  badgeClass,
  iconKind,
  title,
  count,
  actionLabel,
  onAction,
}) {
  return (
    <div className="flex items-center justify-between gap-2 pb-2.5">
      <div className="flex min-w-0 items-center gap-2">
        <span
          className={`grid size-7 shrink-0 place-items-center rounded-lg ${badgeClass}`}
        >
          <SectionBadgeIcon kind={iconKind} />
        </span>
        <h3 className="truncate text-[13px] font-semibold text-slate-900">
          {title}
        </h3>
        {count > 0 && (
          <span className="rounded-md bg-slate-100 px-1.5 py-0.5 font-mono text-[10.5px] font-semibold text-slate-700 tabular-nums">
            {count}
          </span>
        )}
      </div>
      {actionLabel && onAction && (
        <button
          type="button"
          onClick={onAction}
          className="shrink-0 rounded-lg px-2 py-1 text-[11.5px] font-medium text-slate-500 transition-colors hover:bg-slate-100 hover:text-slate-900"
        >
          {actionLabel}
        </button>
      )}
    </div>
  )
}

export function HomeWorkspaceSections({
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
      className="flex flex-col gap-4"
    >
      <div className="grid grid-cols-1 gap-4 @xl:grid-cols-3">
        <div className="flex min-h-[156px] flex-col justify-between rounded-2xl border border-slate-200/85 bg-white p-4 shadow-[0_1px_4px_rgba(15,23,42,0.03)]">
          <div>
            <CardHeader
              badgeClass="bg-emerald-50 text-emerald-700"
              iconKind="tasks"
              title="Pending Tasks"
              count={pendingTasks.length}
              actionLabel="Tasks"
              onAction={onOpenTasks}
            />
            {visibleTasks.length === 0 ? (
              <p className="mt-2 rounded-xl border border-dashed border-slate-200/80 bg-slate-50/50 px-3 py-4 text-center text-xs text-slate-400">
                No pending tasks
              </p>
            ) : (
              <ul className="mt-1.5 flex flex-col gap-1.5">
                {visibleTasks.map((task) => (
                  <li key={task.id}>
                    <button
                      type="button"
                      onClick={onOpenTasks}
                      className="flex w-full items-center justify-between gap-2 rounded-xl border border-slate-100 bg-slate-50/75 px-3 py-2 text-left text-xs transition hover:border-emerald-200 hover:bg-emerald-50/50"
                    >
                      <span className="truncate font-medium text-slate-800">
                        {task.title}
                      </span>
                      <span
                        className={`shrink-0 rounded-md px-1.5 py-0.5 text-[10.5px] font-medium ${
                          task.isPastDue
                            ? 'bg-rose-50 text-rose-600'
                            : 'bg-white text-slate-500'
                        }`}
                      >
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
              className="mt-2.5 self-start text-[11.5px] font-semibold text-emerald-700 hover:underline"
            >
              +{pendingTasks.length - visibleTasks.length} more
            </button>
          )}
        </div>

        <div className="flex min-h-[156px] flex-col justify-between rounded-2xl border border-slate-200/85 bg-white p-4 shadow-[0_1px_4px_rgba(15,23,42,0.03)]">
          <div>
            <CardHeader
              badgeClass="bg-teal-50 text-teal-700"
              iconKind="assessments"
              title="Pending Assessments"
              count={pendingAssessments.length}
              actionLabel="Assessments"
              onAction={onOpenAssessments}
            />
            {visibleAssessments.length === 0 ? (
              <p className="mt-2 rounded-xl border border-dashed border-slate-200/80 bg-slate-50/50 px-3 py-4 text-center text-xs text-slate-400">
                No pending assessments
              </p>
            ) : (
              <ul className="mt-1.5 flex flex-col gap-1.5">
                {visibleAssessments.map((assessment) => (
                  <li key={assessment.id}>
                    <button
                      type="button"
                      onClick={onOpenAssessments}
                      className="flex w-full items-center justify-between gap-2 rounded-xl border border-slate-100 bg-slate-50/75 px-3 py-2 text-left text-xs transition hover:border-teal-200 hover:bg-teal-50/50"
                    >
                      <span className="truncate font-medium text-slate-800">
                        {assessment.title}
                      </span>
                      <span className="shrink-0 rounded-md bg-white px-1.5 py-0.5 font-mono text-[10.5px] text-slate-500">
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
                className="mt-2.5 self-start text-[11.5px] font-semibold text-teal-700 hover:underline"
              >
                +{pendingAssessments.length - visibleAssessments.length} more
              </button>
            )}
        </div>

        <div className="flex min-h-[156px] flex-col justify-between rounded-2xl border border-slate-200/85 bg-slate-50/70 p-4 shadow-[0_1px_4px_rgba(15,23,42,0.02)]">
          <div className="flex flex-1 flex-col">
            <CardHeader
              badgeClass="bg-indigo-50 text-brand-deep"
              iconKind="notes"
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
              className="mt-1 w-full border-b border-slate-200/90 bg-transparent pb-1.5 text-xs font-semibold text-slate-800 placeholder:text-slate-400 focus:border-brand/60 focus:outline-none"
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
            <div className="mt-2 flex items-center justify-between border-t border-slate-200/75 pt-2 text-[11px]">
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
                className="font-semibold text-brand-deep hover:underline"
              >
                Save in Notes
              </button>
            </div>
          )}
        </div>
      </div>

      <div className="grid grid-cols-1 gap-4 @xl:grid-cols-2">
        <div className="flex min-h-[126px] flex-col justify-between rounded-2xl border border-slate-200/85 bg-white p-4 shadow-[0_1px_4px_rgba(15,23,42,0.03)]">
          <div>
            <CardHeader
              badgeClass="bg-cyan-50 text-cyan-700"
              iconKind="meetings"
              title="Upcoming Meetings"
              count={upcomingMeetings.length}
              actionLabel={upcomingMeetings.length > 0 ? 'View' : undefined}
              onAction={onOpenMeetings}
            />
            {upcomingMeetings.length === 0 ? (
              <p className="mt-1 rounded-xl border border-dashed border-slate-200/80 bg-slate-50/50 px-3 py-3.5 text-center text-xs text-slate-400">
                No upcoming meetings scheduled
              </p>
            ) : (
              <ul className="mt-1.5 flex flex-col gap-1.5">
                {upcomingMeetings.map((meeting) => (
                  <li
                    key={meeting.id}
                    className="flex items-center justify-between gap-3 rounded-xl border border-slate-100 bg-slate-50/75 px-3 py-2 text-xs"
                  >
                    <span className="truncate font-medium text-slate-800">
                      {meeting.title}
                    </span>
                    <span className="shrink-0 rounded-md bg-white px-2 py-0.5 font-mono text-[11px] text-slate-500">
                      {meeting.time}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>

        <div className="flex min-h-[126px] flex-col justify-between rounded-2xl border border-indigo-200/65 bg-indigo-50/35 p-4 shadow-[0_1px_4px_rgba(15,23,42,0.02)]">
          <div>
            <CardHeader
              badgeClass="bg-indigo-100/90 text-brand-deep"
              iconKind="assistant"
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
              <p className="mt-1 rounded-xl border border-dashed border-indigo-200/70 bg-white/60 px-3 py-3.5 text-center text-xs text-slate-400">
                No pending questions from your assistant
              </p>
            ) : (
              <ul className="mt-1.5 flex flex-col gap-1.5">
                {pendingReplies.map((item) => (
                  <li
                    key={item.id}
                    className="flex items-center justify-between gap-3 rounded-xl border border-indigo-100 bg-white/90 px-3 py-2 text-xs"
                  >
                    <span className="truncate font-medium text-slate-800">
                      {item.prompt}
                    </span>
                    {onOpenReplies && (
                      <button
                        type="button"
                        onClick={() => onOpenReplies(item)}
                        className="shrink-0 rounded-md bg-indigo-50 px-2 py-0.5 text-[11px] font-semibold text-brand-deep hover:bg-indigo-100"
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
