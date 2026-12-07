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

function ArrowUpRightIcon() {
  return (
    <svg
      width="14"
      height="14"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="M7 17 17 7" />
      <path d="M8 7h9v9" />
    </svg>
  )
}

function CardHeader({
  badgeClass,
  iconKind,
  title,
  count,
  statusLabel,
  activePillClass = 'bg-slate-900 text-white',
  actionLabel,
  onAction,
}) {
  const hasCount = count > 0
  return (
    <div className="pb-2.5">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <span
            className={`grid size-8 shrink-0 place-items-center rounded-xl ${badgeClass}`}
          >
            <SectionBadgeIcon kind={iconKind} />
          </span>
          {hasCount && (
            <span
              className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-semibold tracking-tight tabular-nums ${activePillClass}`}
            >
              {statusLabel || `${count} pending`}
            </span>
          )}
        </div>
        {actionLabel && onAction && (
          <button
            type="button"
            onClick={onAction}
            aria-label={actionLabel}
            title={actionLabel}
            className="grid size-7 shrink-0 place-items-center rounded-lg border border-slate-200/80 bg-white/90 text-slate-500 transition-colors hover:border-slate-300 hover:bg-slate-50 hover:text-slate-900"
          >
            <ArrowUpRightIcon />
          </button>
        )}
      </div>
      <h3 className="font-display mt-2.5 text-[14px] leading-snug font-semibold text-slate-900">
        {title}
      </h3>
    </div>
  )
}

export function HomeWorkspaceSections({
  userId,
  pendingTasks = [],
  pendingTaskCount = pendingTasks.length,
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
  const hasTasks = pendingTasks.length > 0
  const hasPastDueTask = pendingTasks.some((task) => task.isPastDue)
  const hasAssessments = pendingAssessments.length > 0
  const hasDraftNote = Boolean(unsavedNote)
  const hasMeetings = upcomingMeetings.length > 0
  const hasReplies = pendingReplies.length > 0
  const draftContent = unsavedNote?.content ?? ''
  const draftTitle = unsavedNote?.title ?? ''

  function handleDraftChange(field, value) {
    const base = unsavedNote ?? createBlankNote()
    persistUnsavedNote({ ...base, [field]: value }, userId)
  }

  return (
    <section
      aria-label="Pending work, unsaved notes, meetings, and assistant questions"
      className="flex flex-col gap-3.5 @2xl:gap-4"
    >
      <div className="grid grid-cols-1 gap-3.5 @lg:grid-cols-3 @2xl:gap-4">
        <div
          className={`flex min-h-[168px] flex-col justify-between rounded-2xl border p-3.5 transition-shadow sm:p-4 ${
            hasTasks
              ? hasPastDueTask
                ? 'border-rose-300/90 bg-gradient-to-b from-rose-50/60 via-white to-white shadow-[0_2px_12px_rgba(225,29,72,0.08)] ring-1 ring-rose-500/15'
                : 'border-emerald-300/90 bg-gradient-to-b from-emerald-50/60 via-white to-white shadow-[0_2px_12px_rgba(16,185,129,0.08)] ring-1 ring-emerald-500/15'
              : 'border-slate-200/85 bg-white shadow-[0_1px_4px_rgba(15,23,42,0.03)]'
          }`}
        >
          <div>
            <CardHeader
              badgeClass={
                hasTasks
                  ? hasPastDueTask
                    ? 'bg-rose-100 text-rose-700'
                    : 'bg-emerald-100 text-emerald-700'
                  : 'bg-emerald-50 text-emerald-700'
              }
              iconKind="tasks"
              title="Pending Tasks"
              count={pendingTaskCount}
              statusLabel={
                hasPastDueTask
                  ? `${pendingTaskCount} attention`
                  : `${pendingTaskCount} pending`
              }
              activePillClass={
                hasPastDueTask
                  ? 'bg-rose-600 text-white shadow-2xs'
                  : 'bg-emerald-600 text-white shadow-2xs'
              }
              actionLabel="Tasks"
              onAction={onOpenTasks}
            />
            {visibleTasks.length === 0 ? (
              <p className="mt-1 rounded-xl border border-dashed border-slate-200/80 bg-slate-50/50 px-3 py-4 text-center text-xs text-slate-400">
                No pending tasks
              </p>
            ) : (
              <ul className="mt-1 flex flex-col gap-2">
                {visibleTasks.map((task) => (
                  <li key={task.id}>
                    <button
                      type="button"
                      onClick={onOpenTasks}
                      className={`group flex w-full flex-col gap-1.5 rounded-xl border bg-white px-3 py-2.5 text-left shadow-2xs transition-all hover:shadow-xs ${
                        task.isPastDue
                          ? 'border-rose-200/90 hover:border-rose-400'
                          : 'border-emerald-200/85 hover:border-emerald-400'
                      }`}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="flex min-w-0 items-center gap-2">
                          <span
                            aria-hidden="true"
                            className={`size-2 shrink-0 rounded-full ${
                              task.isPastDue ? 'bg-rose-500' : 'bg-emerald-500'
                            }`}
                          />
                          <span className="line-clamp-2 text-[13.5px] leading-snug font-semibold text-slate-900">
                            {task.title}
                          </span>
                        </div>
                        <span
                          className={`shrink-0 text-[11px] font-semibold opacity-0 transition-opacity group-hover:opacity-100 ${
                            task.isPastDue ? 'text-rose-700' : 'text-emerald-700'
                          }`}
                        >
                          Open →
                        </span>
                      </div>
                      {(task.subject || task.isPastDue) && (
                        <div className="flex flex-wrap items-center gap-1.5 pl-4">
                          {task.isPastDue && (
                            <span className="rounded-md bg-rose-50 px-2 py-0.5 text-[11px] font-semibold text-rose-700 ring-1 ring-rose-200/80">
                              Past due
                            </span>
                          )}
                          {task.subject && (
                            <span className="rounded-md bg-emerald-50/90 px-2 py-0.5 text-[11px] font-medium text-emerald-800 ring-1 ring-emerald-200/70">
                              {task.subject}
                            </span>
                          )}
                        </div>
                      )}
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>
          {hasTasks && onOpenTasks && (
            <button
              type="button"
              onClick={onOpenTasks}
              className={`mt-3 flex items-center justify-between border-t pt-2.5 text-xs font-semibold transition-colors ${
                hasPastDueTask
                  ? 'border-rose-100 text-rose-700 hover:text-rose-900'
                  : 'border-emerald-100 text-emerald-700 hover:text-emerald-900'
              }`}
            >
              <span>
                {pendingTaskCount > visibleTasks.length
                  ? `+${pendingTaskCount - visibleTasks.length} more tasks`
                  : 'Review tasks'}
              </span>
              <span aria-hidden="true">→</span>
            </button>
          )}
        </div>

        <div
          className={`flex min-h-[168px] flex-col justify-between rounded-2xl border p-3.5 transition-shadow sm:p-4 ${
            hasAssessments
              ? 'border-teal-300/90 bg-gradient-to-b from-teal-50/60 via-white to-white shadow-[0_2px_12px_rgba(20,184,166,0.08)] ring-1 ring-teal-500/15'
              : 'border-slate-200/85 bg-white shadow-[0_1px_4px_rgba(15,23,42,0.03)]'
          }`}
        >
          <div>
            <CardHeader
              badgeClass={
                hasAssessments
                  ? 'bg-teal-100 text-teal-700'
                  : 'bg-teal-50 text-teal-700'
              }
              iconKind="assessments"
              title="Pending Assessments"
              count={pendingAssessments.length}
              activePillClass="bg-teal-600 text-white shadow-2xs"
              actionLabel="Assessments"
              onAction={onOpenAssessments}
            />
            {visibleAssessments.length === 0 ? (
              <p className="mt-1 rounded-xl border border-dashed border-slate-200/80 bg-slate-50/50 px-3 py-4 text-center text-xs text-slate-400">
                No pending assessments
              </p>
            ) : (
              <ul className="mt-1 flex flex-col gap-2">
                {visibleAssessments.map((assessment) => (
                  <li key={assessment.id}>
                    <button
                      type="button"
                      onClick={onOpenAssessments}
                      className="group flex w-full flex-col gap-1.5 rounded-xl border border-teal-200/85 bg-white px-3 py-2.5 text-left shadow-2xs transition-all hover:border-teal-400 hover:shadow-xs"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="flex min-w-0 items-center gap-2">
                          <span
                            aria-hidden="true"
                            className="size-2 shrink-0 rounded-full bg-teal-500"
                          />
                          <span className="line-clamp-2 text-[13.5px] leading-snug font-semibold text-slate-900">
                            {assessment.title}
                          </span>
                        </div>
                        <span className="shrink-0 text-[11px] font-semibold text-teal-700 opacity-0 transition-opacity group-hover:opacity-100">
                          Open →
                        </span>
                      </div>
                      {(assessment.dueLabel || assessment.status) && (
                        <div className="pl-4">
                          <span className="rounded-md bg-teal-50/90 px-2 py-0.5 font-mono text-[11px] font-medium text-teal-800 ring-1 ring-teal-200/70">
                            {assessment.dueLabel || assessment.status}
                          </span>
                        </div>
                      )}
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>
          {hasAssessments && onOpenAssessments && (
            <button
              type="button"
              onClick={onOpenAssessments}
              className="mt-3 flex items-center justify-between border-t border-teal-100 pt-2.5 text-xs font-semibold text-teal-700 transition-colors hover:text-teal-900"
            >
              <span>
                {pendingAssessments.length > visibleAssessments.length
                  ? `+${pendingAssessments.length - visibleAssessments.length} more assessments`
                  : 'Review assessments'}
              </span>
              <span aria-hidden="true">→</span>
            </button>
          )}
        </div>

        <div
          className={`flex min-h-[168px] flex-col justify-between rounded-2xl border p-3.5 transition-shadow sm:p-4 ${
            hasDraftNote
              ? 'border-indigo-300/85 bg-gradient-to-b from-indigo-50/55 via-white to-white shadow-[0_2px_12px_rgba(54,89,184,0.07)] ring-1 ring-indigo-500/15'
              : 'border-slate-200/85 bg-slate-50/75 shadow-[0_1px_4px_rgba(15,23,42,0.02)]'
          }`}
        >
          <div className="flex flex-1 flex-col">
            <CardHeader
              badgeClass={
                hasDraftNote
                  ? 'bg-indigo-100 text-brand-deep'
                  : 'bg-indigo-50 text-brand-deep'
              }
              iconKind="notes"
              title="Unsaved Notes"
              count={hasDraftNote ? 1 : 0}
              statusLabel="Draft"
              activePillClass="bg-brand text-white shadow-2xs"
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
              className="mt-1 w-full border-b border-slate-200/90 bg-transparent pb-1.5 text-[13px] font-semibold text-slate-900 placeholder:text-slate-400 focus:border-brand/60 focus:outline-none"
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
            <div className="mt-2 flex items-center justify-between border-t border-slate-200/75 pt-2.5 text-xs">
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
                Save in Notes →
              </button>
            </div>
          )}
        </div>
      </div>

      <div className="grid grid-cols-1 gap-3.5 @lg:grid-cols-2 @2xl:gap-4">
        <div
          className={`flex min-h-[132px] flex-col justify-between rounded-2xl border p-3.5 transition-shadow sm:p-4 ${
            hasMeetings
              ? 'border-cyan-300/90 bg-gradient-to-b from-cyan-50/55 via-white to-white shadow-[0_2px_10px_rgba(8,145,178,0.07)]'
              : 'border-slate-200/85 bg-white shadow-[0_1px_4px_rgba(15,23,42,0.03)]'
          }`}
        >
          <div>
            <CardHeader
              badgeClass={
                hasMeetings
                  ? 'bg-cyan-100 text-cyan-700'
                  : 'bg-cyan-50 text-cyan-700'
              }
              iconKind="meetings"
              title="Upcoming Meetings"
              count={upcomingMeetings.length}
              statusLabel={`${upcomingMeetings.length} scheduled`}
              activePillClass="bg-cyan-600 text-white shadow-2xs"
              actionLabel={hasMeetings ? 'View' : undefined}
              onAction={onOpenMeetings}
            />
            {upcomingMeetings.length === 0 ? (
              <p className="mt-1 rounded-xl border border-dashed border-slate-200/80 bg-slate-50/50 px-3 py-3.5 text-center text-xs text-slate-400">
                No upcoming meetings scheduled
              </p>
            ) : (
              <ul className="mt-1 flex flex-col gap-2">
                {upcomingMeetings.map((meeting) => (
                  <li
                    key={meeting.id}
                    className="flex items-center justify-between gap-3 rounded-xl border border-cyan-200/80 bg-white px-3 py-2.5 text-[13px] shadow-2xs"
                  >
                    <span className="truncate font-semibold text-slate-900">
                      {meeting.title}
                    </span>
                    <span className="shrink-0 rounded-md bg-cyan-50 px-2 py-0.5 font-mono text-[11px] font-medium text-cyan-800">
                      {meeting.time}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>

        <div
          className={`flex min-h-[132px] flex-col justify-between rounded-2xl border p-3.5 transition-shadow sm:p-4 ${
            hasReplies
              ? 'border-indigo-300/90 bg-gradient-to-b from-indigo-50/70 via-white to-white shadow-[0_2px_10px_rgba(54,89,184,0.08)]'
              : 'border-indigo-200/65 bg-indigo-50/35 shadow-[0_1px_4px_rgba(15,23,42,0.02)]'
          }`}
        >
          <div>
            <CardHeader
              badgeClass="bg-indigo-100/90 text-brand-deep"
              iconKind="assistant"
              title="Agent Questions · Pending Reply"
              count={pendingReplies.length}
              statusLabel={`${pendingReplies.length} awaiting`}
              activePillClass="bg-brand-deep text-white shadow-2xs"
              actionLabel={hasReplies ? 'Reply' : undefined}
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
              <ul className="mt-1 flex flex-col gap-2">
                {pendingReplies.map((item) => (
                  <li
                    key={item.id}
                    className="flex items-center justify-between gap-3 rounded-xl border border-indigo-200/80 bg-white px-3 py-2.5 text-[13px] shadow-2xs"
                  >
                    <span className="truncate font-semibold text-slate-900">
                      {item.prompt}
                    </span>
                    {onOpenReplies && (
                      <button
                        type="button"
                        onClick={() => onOpenReplies(item)}
                        className="shrink-0 rounded-lg bg-indigo-50 px-2.5 py-1 text-[11px] font-semibold text-brand-deep hover:bg-indigo-100"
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
