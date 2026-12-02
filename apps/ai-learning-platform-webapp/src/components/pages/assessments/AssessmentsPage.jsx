import { useAssessments } from './useAssessments.js'
import { useEffect, useMemo, useState } from 'react'
import AssessmentDetailCard from './AssessmentDetailCard.jsx'
import {
  ASSESSMENT_STATUS_FILTERS,
  ASSESSMENT_STATUS_META,
} from './assessmentsData.js'

function AssessmentRegisterRow({ assessment, index, selected, onSelect }) {
  const meta =
    ASSESSMENT_STATUS_META[assessment.status] ?? ASSESSMENT_STATUS_META.new
  const code = `AS-${String(index + 1).padStart(2, '0')}`

  return (
    <button
      type="button"
      onClick={onSelect}
      aria-pressed={selected}
      className={`flex w-full items-center justify-between gap-4 border-l-4 px-4 py-3.5 text-left transition ${
        selected
          ? 'border-l-teal-600 bg-teal-50/45'
          : 'border-l-transparent bg-white hover:bg-slate-50/80'
      }`}
    >
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-center gap-2 text-[11px]">
          <span className="font-mono font-semibold text-slate-400">{code}</span>
          {assessment.subject && (
            <span className="font-semibold text-slate-600 uppercase">
              {assessment.subject}
            </span>
          )}
          {assessment.chapter && (
            <span className="text-slate-400">· {assessment.chapter}</span>
          )}
        </div>
        <p className="font-display mt-1 truncate text-[14px] font-semibold text-slate-900">
          {assessment.title}
        </p>
      </div>

      <div className="flex shrink-0 items-center gap-3">
        {assessment.totalMarks != null && (
          <span className="font-mono text-xs font-medium text-slate-500 tabular-nums">
            {assessment.totalMarks} marks
          </span>
        )}
        <span
          className={`inline-flex items-center gap-1 rounded border px-2 py-0.5 text-[10.5px] font-semibold ${meta.pillClass}`}
        >
          <span className={`h-1.5 w-1.5 rounded-full ${meta.dotClass}`} />
          {meta.label}
        </span>
      </div>
    </button>
  )
}

export default function AssessmentsPage({ onAskAgentRead, onContextChange }) {
  const {
    assessments,
    busy,
    error,
    open,
    attach: handleAttachPdf,
    clear: handleClearPdf,
    submit: handleSubmitPdf,
  } = useAssessments()
  const [statusFilter, setStatusFilter] = useState('all')
  const [subjectFilter, setSubjectFilter] = useState('all')
  const [selectedId, setSelectedId] = useState('')

  const subjects = useMemo(() => {
    const seen = new Set(
      assessments.map((item) => item.subject).filter(Boolean),
    )
    return ['all', ...seen]
  }, [assessments])

  const counts = useMemo(
    () => ({
      all: assessments.length,
      new: assessments.filter((item) => item.status === 'new').length,
      active: assessments.filter((item) => item.status === 'active').length,
      past_due: assessments.filter((item) => item.status === 'past_due').length,
      submitted: assessments.filter((item) => item.status === 'submitted')
        .length,
    }),
    [assessments],
  )

  const filteredAssessments = useMemo(
    () =>
      assessments.filter((item) => {
        const matchesStatus =
          statusFilter === 'all' || item.status === statusFilter
        const matchesSubject =
          subjectFilter === 'all' || item.subject === subjectFilter
        return matchesStatus && matchesSubject
      }),
    [assessments, statusFilter, subjectFilter],
  )

  const selectedAssessment = useMemo(() => {
    if (!selectedId) return null
    return filteredAssessments.find((item) => item.id === selectedId) ?? null
  }, [filteredAssessments, selectedId])

  useEffect(() => {
    onContextChange?.({ assessmentId: selectedId || undefined })
    return () => onContextChange?.(null)
  }, [selectedId, onContextChange])
  function handleSelectAssessment(id) {
    setSelectedId((prev) => (prev === id ? '' : id))
    open(id)
  }

  return (
    <div className="@container w-full space-y-5 p-5 sm:p-8">
      {error && (
        <p
          role="alert"
          className="rounded-lg bg-rose-50 p-3 text-sm text-rose-700"
        >
          {error}
        </p>
      )}
      <div className="flex flex-col gap-3 @3xl:flex-row @3xl:items-center @3xl:justify-between">
        <div className="flex flex-wrap items-center gap-3">
          <h1 className="font-display text-xl font-semibold tracking-tight text-slate-900">
            Assessments
          </h1>

          <div
            role="tablist"
            aria-label="Filter assessments by status"
            className="flex flex-wrap items-center gap-1.5"
          >
            {ASSESSMENT_STATUS_FILTERS.map((tab) => {
              const active = statusFilter === tab.id
              return (
                <button
                  key={tab.id}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => setStatusFilter(tab.id)}
                  className={`inline-flex items-center gap-1.5 rounded-md border px-2.5 py-1 text-xs font-semibold transition ${
                    active
                      ? 'border-teal-600 bg-teal-600 text-white'
                      : 'border-slate-200 bg-white text-slate-600 hover:border-slate-300 hover:text-slate-900'
                  }`}
                >
                  <span>{tab.label}</span>
                  <span
                    className={`font-mono text-[10.5px] tabular-nums ${
                      active ? 'text-teal-100' : 'text-slate-400'
                    }`}
                  >
                    {counts[tab.id]}
                  </span>
                </button>
              )
            })}
          </div>
        </div>

        {subjects.length > 1 && (
          <div
            aria-label="Filter assessments by subject"
            className="flex flex-wrap items-center gap-1"
          >
            {subjects.map((subject) => {
              const active = subjectFilter === subject
              return (
                <button
                  key={subject}
                  type="button"
                  onClick={() => setSubjectFilter(subject)}
                  className={`rounded border px-2 py-0.5 text-[11px] font-semibold transition ${
                    active
                      ? 'border-teal-600 bg-teal-50 text-teal-800'
                      : 'border-slate-200 bg-white text-slate-600 hover:border-slate-300'
                  }`}
                >
                  {subject === 'all' ? 'All subjects' : subject}
                </button>
              )
            })}
          </div>
        )}
      </div>

      {assessments.length === 0 ? (
        <div className="rounded-lg border border-dashed border-slate-200 bg-white px-4 py-10 text-center text-xs text-slate-400">
          Assessments appear after you finish every topic in a chapter with your
          tutor.
        </div>
      ) : filteredAssessments.length === 0 ? (
        <div className="rounded-lg border border-dashed border-slate-300 bg-white p-8 text-center">
          <p className="font-display text-sm font-semibold text-slate-900">
            No matching assessments
          </p>
          <button
            type="button"
            onClick={() => {
              setStatusFilter('all')
              setSubjectFilter('all')
            }}
            className="mt-3 rounded-md bg-teal-600 px-3.5 py-1.5 text-xs font-semibold text-white transition hover:bg-teal-700"
          >
            Show all
          </button>
        </div>
      ) : (
        <div className="space-y-4">
          <div
            className="overflow-hidden rounded-lg border border-slate-200 bg-white"
            aria-label="Assessment register"
          >
            <div className="flex items-center justify-between border-b border-slate-200 bg-slate-50 px-4 py-2 text-[10.5px] font-semibold tracking-wider text-slate-500 uppercase">
              <span>Assessment</span>
              <span>Status</span>
            </div>
            <div className="divide-y divide-slate-200">
              {filteredAssessments.map((item, index) => (
                <AssessmentRegisterRow
                  key={item.id}
                  assessment={item}
                  index={index}
                  selected={selectedAssessment?.id === item.id}
                  onSelect={() => handleSelectAssessment(item.id)}
                />
              ))}
            </div>
          </div>

          {selectedAssessment && (
            <AssessmentDetailCard
              key={selectedAssessment.id}
              busy={busy}
              assessment={selectedAssessment}
              onAttachPdf={handleAttachPdf}
              onClearPdf={handleClearPdf}
              onSubmitPdf={handleSubmitPdf}
              onAskAgentRead={onAskAgentRead}
              onClose={() => setSelectedId('')}
            />
          )}
        </div>
      )}
    </div>
  )
}
