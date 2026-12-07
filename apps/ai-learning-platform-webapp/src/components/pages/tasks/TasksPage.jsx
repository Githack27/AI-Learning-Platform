import { useEffect, useState } from 'react'
import TaskComposerCard from './TaskComposerCard.jsx'
import { useHomework } from './useHomework.js'
import ProtectedWork from './ProtectedWork.jsx'
import { InAppOnlyIcon } from './TaskIcons.jsx'
import { STATUS_FILTERS, STATUS_META } from './tasksData.js'

import ClassAssignment from './ClassAssignment.jsx'

function TaskSlipCard({ task, selected, onSelect }) {
  let marksLabel = task.estimatedMinutes ? `~${task.estimatedMinutes}m` : ''
  if (task.source === 'teacher') {
    marksLabel = task.reviewedAt ? `${task.score}/${task.maxMarks}` : `${task.maxMarks} marks`
    if (task.status === 'submitted' && !task.reviewedAt) marksLabel = 'Awaiting review'
  } else if (task.status === 'submitted') {
    marksLabel = task.score == null ? 'Awaiting review' : `${task.score}%`
  }
  const meta = task.isPastDue
    ? {
        shortLabel: 'Past due',
        pillClass: 'border-rose-200 bg-rose-50 text-rose-700',
        dotClass: 'bg-rose-600',
      }
    : (STATUS_META[task.status] ?? STATUS_META.ready)

  return (
    <button
      type="button"
      onClick={onSelect}
      aria-pressed={selected}
      className={`group relative flex flex-col justify-between rounded-xl border p-3.5 text-left transition ${
        selected
          ? 'border-emerald-600 border-l-4 bg-emerald-50/40 shadow-[0_2px_10px_-3px_rgba(5,150,105,0.16)]'
          : 'border-slate-200 bg-white hover:border-slate-300 hover:bg-slate-50/50'
      }`}
    >
      <div>
        <div className="flex items-center justify-between gap-2">
          <span className="truncate text-[10.5px] font-semibold tracking-wider text-slate-500 uppercase">
            {task.subject}
          </span>
          <span
            className={`inline-flex shrink-0 items-center gap-1 rounded-full border px-2 py-0.5 text-[10px] font-semibold ${meta.pillClass}`}
          >
            <span
              className={`h-1.5 w-1.5 rounded-full ${
                task.status === 'submitted' ? 'bg-white' : meta.dotClass
              }`}
            />
            {task.reviewedAt ? 'Reviewed' : meta.shortLabel}
          </span>
        </div>

        <p className="font-display mt-1.5 line-clamp-1 text-[13.5px] font-semibold text-slate-900">
          {task.title}
        </p>

        <p className="mt-0.5 line-clamp-1 text-xs text-slate-500">
          {task.source === 'teacher' ? `Assigned by ${task.teacher}` : task.chapter}
        </p>
      </div>

      <div className="mt-3 flex items-center justify-between border-t border-slate-100 pt-2 text-[10.5px] text-slate-400">
        <span>
          {task.dueAt ? 'Due ' + new Date(task.dueAt).toLocaleString('en-IN', {
            timeZone: 'Asia/Kolkata',
            day: 'numeric',
            month: 'short',
            hour: 'numeric',
            minute: '2-digit',
          }) + ' IST' : 'No due date'}
        </span>
        <span className="font-medium text-slate-600">
          {marksLabel}
        </span>
      </div>
    </button>
  )
}

function EmptyDeckNotice() {
  return (
    <div
      aria-label="Empty task deck"
      className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-dashed border-emerald-600/35 bg-emerald-50/25 px-4 py-3.5"
    >
      <div className="min-w-0">
        <p className="font-display text-[13px] font-semibold text-slate-900">
          No tasks yet
        </p>
        <p className="mt-0.5 text-xs text-slate-600">
          Your teacher assignments and tutor homework will appear here.
        </p>
      </div>
      <span className="inline-flex shrink-0 items-center gap-1.5 text-[11px] font-semibold text-emerald-800">
        <InAppOnlyIcon className="h-3.5 w-3.5 text-emerald-700" />
        In-app answers only
      </span>
    </div>
  )
}

export default function TasksPage({ onContextChange, onDiscuss, institute, onProfile }) {
  const [selection, setSelection] = useState(null)
  const [classNotice, setClassNotice] = useState('')
  const [statusFilter, setStatusFilter] = useState('all')
  const [subjectFilter, setSubjectFilter] = useState('all')
  const data = useHomework(selection, statusFilter, subjectFilter)
  const tasks = data.items

  const subjects = ['all', ...data.subjects]
  const counts = {
    all: data.stats?.total || 0,
    ready: data.stats?.ready || 0,
    draft: data.stats?.draft || 0,
    submitted: data.stats?.completed || 0,
    overdue: data.stats?.overdue || 0,
  }

  const selectedSummary = tasks.find(item => item.id === selection?.id && item.source === selection?.source)
  const tutorId = selectedSummary?.source === 'tutor' ? selectedSummary.id : undefined
  const selectedTask = data.task?.id === tutorId ? data.task : null
  useEffect(() => {
    onContextChange?.({ taskId: tutorId })
  }, [tutorId, onContextChange])
  const nextOpenTask = tasks.find(item => item !== selectedSummary && !item.isPastDue &&
    (item.status === 'ready' || item.status === 'draft'))

  function handleSelectTask(task) {
    if (data.busy) return
    setSelection(task === selectedSummary ? null : { id: task.id, source: task.source })
  }

  return (
    <div className="@container w-full space-y-5 p-5 sm:p-8">
      <div className="space-y-3">
        <div className="flex flex-wrap items-baseline justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2.5">
            <h1 className="font-display text-xl font-semibold tracking-tight text-slate-900">Tasks</h1>
            {data.stats?.average_score != null && (
              <span className="text-xs font-medium text-slate-500 tabular-nums">
                · Avg{' '}
                <strong className="font-semibold text-emerald-700">
                  {data.stats.average_score}%
                </strong>
              </span>
            )}
          </div>

          {subjects.length > 1 && (
            <div
              aria-label="Filter tasks by subject"
              className="flex flex-wrap items-center gap-1.5"
            >
              {subjects.map((subject) => {
                const active = subjectFilter === subject
                return (
                  <button
                    key={subject}
                    type="button"
                    disabled={data.busy}
                    onClick={() => setSubjectFilter(subject)}
                    className={`rounded-md px-2 py-1 text-[11.5px] font-medium transition ${
                      active
                        ? 'bg-emerald-50 font-semibold text-emerald-800'
                        : 'text-slate-500 hover:bg-slate-100 hover:text-slate-800'
                    }`}
                  >
                    {subject === 'all' ? 'All subjects' : subject}
                  </button>
                )
              })}
            </div>
          )}
        </div>
        {onProfile && !institute && (
          <button type="button" className="text-sm font-semibold text-brand" onClick={onProfile}>
            Add your institute in Profile to receive teacher assignments
          </button>
        )}

        <div
          role="tablist"
          aria-label="Filter tasks by status"
          className="flex flex-wrap items-center gap-5 border-b border-slate-200"
        >
          {STATUS_FILTERS.map((tab) => {
            const active = statusFilter === tab.id
            return (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-label={`${tab.label} ${counts[tab.id]}`}
                aria-selected={active}
                disabled={data.busy}
                onClick={() => setStatusFilter(tab.id)}
                className={`-mb-px inline-flex items-center gap-1.5 border-b-2 pb-2.5 text-xs font-semibold transition ${
                  active
                    ? 'border-emerald-600 text-emerald-700'
                    : 'border-transparent text-slate-500 hover:text-slate-800'
                }`}
              >
                <span>{tab.label}</span>
                <span className="text-[11px] font-medium text-slate-400 tabular-nums">
                  {counts[tab.id]}
                </span>
              </button>
            )
          })}
        </div>
      </div>

      {classNotice && <p role="status" className="text-sm font-medium text-emerald-800">{classNotice}</p>}
      {data.submissionScore != null && (
        <p
          role="status"
          className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm font-semibold text-emerald-900"
        >
          Homework submitted. Score: {data.submissionScore}%. View Submitted for
          the saved feedback.
        </p>
      )}
      {data.loading && (
        <p role="status" className="text-sm text-slate-500">
          Loading your tasks…
        </p>
      )}
      {data.error && (
        <div
          role="alert"
          className="rounded-xl border border-rose-200 bg-rose-50 p-4 text-xs text-rose-800"
        >
          {data.error}
          <button
            type="button"
            disabled={data.busy}
            onClick={() => {
              data.refresh()
              data.reopen()
            }}
            className="ml-3 underline"
          >
            Reload tasks
          </button>
        </div>
      )}
      {data.stats && data.total > tasks.length && (
        <p className="text-xs text-slate-500">
          Showing {tasks.length} of {data.total} matching tasks. Load more to
          view earlier work.
        </p>
      )}

      {!data.loading && !data.error && tasks.length === 0 && (statusFilter !== 'all' || subjectFilter !== 'all') ? (
        <div className="rounded-xl border border-dashed border-slate-300 bg-white p-8 text-center">
          <p className="font-display text-sm font-semibold text-slate-900">
            No tasks match these filters
          </p>
          <button
            type="button"
            onClick={() => {
              setStatusFilter('all')
              setSubjectFilter('all')
            }}
            className="mt-3 rounded-lg bg-emerald-600 px-3.5 py-1.5 text-xs font-semibold text-white transition hover:bg-emerald-700"
          >
            Show all tasks
          </button>
        </div>
      ) : (
        <div className="space-y-4">
          {tasks.length === 0 ? (
            !data.loading && !data.error && <EmptyDeckNotice />
          ) : (
            <div
              className="grid grid-cols-1 gap-2.5 @lg:grid-cols-2 @3xl:grid-cols-3 @5xl:grid-cols-4"
              aria-label="Assigned task deck"
            >
              {tasks.map((task) => (
                <TaskSlipCard
                  key={task.source + ':' + task.id}
                  task={task}
                  selected={selectedSummary === task}
                  onSelect={() => handleSelectTask(task)}
                />
              ))}
            </div>
          )}

          {selectedSummary && (
            <div>
              {selectedSummary.source === 'teacher' && (
                <ClassAssignment
                  key={selectedSummary.id}
                  summary={selectedSummary}
                  onClose={() => setSelection(null)}
                  onSubmitted={() => {
                    setClassNotice(`Submitted “${selectedSummary.title}” for teacher review.`)
                    if (statusFilter === 'ready') setStatusFilter('submitted')
                    window.dispatchEvent(new Event('homework-updated'))
                  }}
                />
              )}
              {data.opening && (
                <p role="status" className="mb-3 text-xs text-slate-500">
                  Opening protected workspace…
                </p>
              )}
              {selectedTask && (
                <ProtectedWork>
                  <TaskComposerCard
                    task={selectedTask}
                    busy={
                      data.busy ||
                      data.opening ||
                      selectedTask.status === 'grading'
                    }
                    draftFeedback={data.notice}
                    onChangeAnswer={data.updateAnswer}
                    onDiscuss={onDiscuss}
                    onClose={() => setSelection(null)}
                    onSelectConfidence={(confidence) =>
                      data.update({ confidence })
                    }
                    onSaveDraft={() => data.save(false)}
                    onSubmitInApp={() => data.save(true)}
                    onSelectNextOpen={() => {
                      if (nextOpenTask) {
                        setStatusFilter('all')
                        setSubjectFilter('all')
                        setSelection({ id: nextOpenTask.id, source: nextOpenTask.source })
                      }
                    }}
                    hasNextOpenTask={Boolean(nextOpenTask)}
                  />
                </ProtectedWork>
              )}
            </div>
          )}
        </div>
      )}

      {data.hasMore && (
        <button
          type="button"
          onClick={data.loadMore}
          disabled={data.busy}
          className="rounded-lg border border-slate-200 px-4 py-2 text-xs font-semibold text-slate-600 hover:bg-slate-50"
        >
          Load earlier tasks
        </button>
      )}
      <button type="button" disabled={data.loading} onClick={() => data.refresh()}
        className="text-xs font-semibold text-brand">Refresh tasks</button>
    </div>
  )
}
