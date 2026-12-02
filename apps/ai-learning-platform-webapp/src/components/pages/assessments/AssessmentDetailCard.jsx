import { useRef, useState } from 'react'
import {
  ASSESSMENT_STATUS_META,
  MAX_ASSESSMENT_PDF_BYTES,
} from './assessmentsData.js'
import {
  AgentReadIcon,
  ClockMiniIcon,
  PdfFileIcon,
  TeacherApprovalIcon,
  UploadScanIcon,
} from './AssessmentIcons.jsx'

function formatFileSize(bytes) {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 KB'
  if (bytes < 1024 * 1024) {
    return `${Math.max(1, Math.round(bytes / 1024))} KB`
  }
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`
}

function validatePdfFile(file) {
  if (!file) return 'No file selected.'
  const isPdfType = file.type === 'application/pdf'
  const hasPdfExtension = file.name.toLowerCase().endsWith('.pdf')
  if (!isPdfType && !hasPdfExtension) {
    return 'Only scanned PDF files (.pdf) are allowed.'
  }
  if (file.size === 0) {
    return 'Selected file is empty.'
  }
  if (file.size > MAX_ASSESSMENT_PDF_BYTES) {
    return 'PDF exceeds the 25 MB limit.'
  }
  return ''
}

export default function AssessmentDetailCard({
  assessment,
  busy = false,
  onAttachPdf,
  onClearPdf,
  onSubmitPdf,
  onAskAgentRead,
  onClose,
}) {
  const inputRef = useRef(null)
  const [dragActive, setDragActive] = useState(false)
  const [fileError, setFileError] = useState('')

  if (!assessment) return null

  const statusMeta =
    ASSESSMENT_STATUS_META[assessment.status] ?? ASSESSMENT_STATUS_META.new
  const isSubmitted =
    assessment.status === 'submitted' && !assessment.submission?.canResubmit
  const stagedFile = assessment.stagedPdf
  const submittedFile = assessment.submittedPdf

  const specCells = [
    { label: 'Subject', value: assessment.subject || '—' },
    { label: 'Chapter', value: assessment.chapter || '—' },
    {
      label: 'Marks',
      value: assessment.totalMarks != null ? `${assessment.totalMarks}` : '—',
    },
    { label: 'Due', value: assessment.dueLabel || '—' },
  ]

  function processSelectedFile(file) {
    if (!file) return
    const validationMessage = validatePdfFile(file)
    if (validationMessage) {
      setFileError(validationMessage)
      return
    }
    setFileError('')
    onAttachPdf?.(assessment.id, {
      name: file.name,
      size: file.size,
      file,
    })
  }

  function handleFileInputChange(event) {
    const file = event.target.files?.[0]
    processSelectedFile(file)
    event.target.value = ''
  }

  function handleDrop(event) {
    event.preventDefault()
    setDragActive(false)
    if (isSubmitted) return
    const file = event.dataTransfer.files?.[0]
    processSelectedFile(file)
  }

  return (
    <section
      aria-label="Assessment examination folio"
      className="@container overflow-hidden rounded-lg border border-slate-200 border-l-4 border-l-teal-600 bg-white"
    >
      <div className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-200 px-5 py-4">
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2 text-[11px] font-medium text-teal-700">
            {assessment.chapter && <span>{assessment.chapter}</span>}
            {assessment.durationMinutes != null && (
              <span className="inline-flex items-center gap-1 text-slate-500">
                <ClockMiniIcon className="h-3 w-3" />
                {assessment.durationMinutes} min
              </span>
            )}
          </div>
          <h2 className="font-display mt-1 text-lg leading-snug font-semibold text-slate-900">
            {assessment.title}
          </h2>
        </div>

        <div className="flex shrink-0 items-center gap-2">
          <span
            className={`inline-flex items-center gap-1.5 rounded border px-2.5 py-1 text-[11px] font-semibold ${statusMeta.pillClass}`}
          >
            <span
              className={`h-1.5 w-1.5 rounded-full ${statusMeta.dotClass}`}
            />
            {statusMeta.label}
          </span>
          {onClose && (
            <button
              type="button"
              onClick={onClose}
              className="rounded border border-slate-200 px-2.5 py-1 text-[11px] font-semibold text-slate-600 transition hover:bg-slate-50 hover:text-slate-900"
            >
              Hide
            </button>
          )}
        </div>
      </div>

      <dl className="grid grid-cols-2 divide-y divide-slate-200 border-b border-slate-200 bg-slate-50/50 @xl:grid-cols-4 @xl:divide-x @xl:divide-y-0">
        {specCells.map((cell) => (
          <div key={cell.label} className="min-w-0 px-4 py-3">
            <dt className="text-[10.5px] font-semibold tracking-wider text-slate-400 uppercase">
              {cell.label}
            </dt>
            <dd className="mt-1 truncate text-xs font-semibold text-slate-800">
              {cell.value}
            </dd>
          </div>
        ))}
      </dl>

      <div className="space-y-5 p-5">
        {assessment.sections?.length > 0 && (
          <div>
            <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-xs font-semibold text-slate-900">
                Paper Sections
              </h3>
              {assessment.paperUrl && (
                <a
                  href={assessment.paperUrl}
                  download
                  rel="noreferrer"
                  className="text-xs font-semibold text-teal-700 hover:underline"
                >
                  Download question paper PDF
                </a>
              )}
            </div>

            <div className="overflow-hidden rounded-md border border-slate-200">
              <div className="grid grid-cols-[110px_minmax(0,1fr)_72px] border-b border-slate-200 bg-slate-50 px-3.5 py-2 text-[10.5px] font-semibold tracking-wider text-slate-500 uppercase">
                <span>Section</span>
                <span>Pattern</span>
                <span className="text-right">Marks</span>
              </div>
              <div className="divide-y divide-slate-200 text-xs">
                {assessment.sections.map((sec) => (
                  <div
                    key={sec.id || sec.title}
                    className="grid grid-cols-[110px_minmax(0,1fr)_72px] items-center gap-2 px-3.5 py-2.5"
                  >
                    <span className="font-semibold text-slate-900">
                      {sec.title}
                    </span>
                    <span className="text-slate-600">
                      {sec.description || '—'}
                    </span>
                    <span className="text-right font-mono font-semibold text-teal-800 tabular-nums">
                      {sec.marks != null ? sec.marks : '—'}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}

        {assessment.instructions?.length > 0 && (
          <ul className="space-y-1 text-xs text-slate-600">
            {assessment.instructions.map((line) => (
              <li key={line} className="flex items-start gap-2">
                <span className="mt-1.5 h-1 w-1 shrink-0 rounded-full bg-teal-600" />
                <span>{line}</span>
              </li>
            ))}
          </ul>
        )}

        <div className="rounded-md border border-dashed border-teal-600/45 bg-teal-50/15 p-4">
          <p className="mb-3 text-xs leading-6 text-slate-600">
            Write answers with the printed question numbers. You do not need to
            copy the questions. Upload a clear, upright scan of all your answers
            in one PDF (up to 25 MB and 20 pages).
          </p>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-900">
              <PdfFileIcon className="h-4 w-4 text-teal-700" />
              PDF Submission
            </span>
            <span className="font-mono text-[11px] font-medium text-teal-800">
              .PDF ONLY
            </span>
          </div>

          {isSubmitted && submittedFile ? (
            <div className="mt-3 flex flex-wrap items-center justify-between gap-3 rounded-md border border-teal-200 bg-white px-3.5 py-3">
              <div className="flex min-w-0 items-center gap-2.5">
                <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded bg-teal-600 text-white">
                  <PdfFileIcon className="h-4 w-4" />
                </span>
                <div className="min-w-0">
                  <p className="truncate text-xs font-semibold text-slate-900">
                    {submittedFile.name}
                  </p>
                  <p className="text-[11px] text-slate-500">
                    {formatFileSize(submittedFile.size)}
                    {assessment.submittedAt
                      ? ` · ${assessment.submittedAt}`
                      : ''}
                  </p>
                </div>
              </div>
              <span className="rounded border border-teal-600 bg-teal-600 px-2.5 py-0.5 text-[11px] font-semibold text-white">
                Submitted PDF
              </span>
            </div>
          ) : (
            <>
              <input
                ref={inputRef}
                type="file"
                accept="application/pdf,.pdf"
                onChange={handleFileInputChange}
                className="hidden"
              />

              <div
                onDragOver={(event) => {
                  event.preventDefault()
                  setDragActive(true)
                }}
                onDragLeave={() => setDragActive(false)}
                onDrop={handleDrop}
                className={`mt-3 flex flex-col items-center justify-center rounded-md border border-dashed px-4 py-5 text-center transition ${
                  dragActive
                    ? 'border-teal-600 bg-teal-50/70'
                    : 'border-slate-300 bg-white hover:border-teal-500'
                }`}
              >
                <UploadScanIcon className="h-5 w-5 text-teal-700" />
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => inputRef.current?.click()}
                  className="mt-2.5 rounded-md border border-teal-600 bg-white px-3.5 py-1.5 text-xs font-semibold text-teal-700 transition hover:bg-teal-50"
                >
                  Select PDF
                </button>
              </div>

              {fileError && (
                <p
                  role="alert"
                  className="mt-2.5 rounded border border-slate-300 bg-slate-100 px-3 py-2 text-xs font-medium text-slate-800"
                >
                  {fileError}
                </p>
              )}

              {stagedFile && (
                <div className="mt-3 flex flex-wrap items-center justify-between gap-2.5 rounded-md border border-teal-200 bg-white px-3.5 py-2.5">
                  <div className="flex min-w-0 items-center gap-2">
                    <PdfFileIcon className="h-4 w-4 shrink-0 text-teal-700" />
                    <span className="truncate text-xs font-semibold text-slate-900">
                      {stagedFile.name}
                    </span>
                    <span className="text-[11px] text-slate-500">
                      ({formatFileSize(stagedFile.size)})
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setFileError('')
                      onClearPdf?.(assessment.id)
                    }}
                    className="text-xs font-semibold text-slate-600 hover:text-slate-900"
                  >
                    Remove
                  </button>
                </div>
              )}

              <div className="mt-3 flex justify-end">
                <button
                  type="button"
                  disabled={!stagedFile || busy}
                  onClick={() => onSubmitPdf?.(assessment.id)}
                  className="rounded-md bg-teal-600 px-4 py-2 text-xs font-semibold text-white transition hover:bg-teal-700 disabled:cursor-not-allowed disabled:bg-slate-200 disabled:text-slate-400"
                >
                  {busy ? 'Uploading...' : 'Submit PDF'}
                </button>
              </div>
            </>
          )}
        </div>
      </div>

      {assessment.submission && (
        <section
          aria-label="Assessment review"
          className="space-y-3 border-t border-slate-200 p-5"
        >
          <h3 className="text-sm font-semibold text-teal-800">
            {assessment.submission.status === 'reviewed'
              ? `AI review: ${assessment.submission.result.score}% (${assessment.submission.result.earned}/${assessment.submission.result.possible})`
              : ['queued', 'processing'].includes(assessment.submission.status)
                ? 'Scanning and reviewing your PDF...'
                : 'Scan needs attention'}
          </h3>
          <p className="text-xs leading-6 text-slate-500">
            AI marks are provisional. Teacher approval will be available in a
            future update.
          </p>
          {assessment.submission.error && (
            <p role="alert" className="text-xs leading-6 text-amber-800">
              {assessment.submission.error}
              {assessment.submission.canResubmit
                ? ' You can select and submit a clearer PDF above.'
                : ''}
            </p>
          )}
          {assessment.submission.result?.questions?.map((q) => (
            <details
              key={q.number}
              className="rounded border border-slate-200 p-3 text-xs leading-6"
            >
              <summary className="cursor-pointer font-semibold">
                Question {q.number}: {q.earned}/{q.possible}
              </summary>
              <p className="mt-2 whitespace-pre-wrap">{q.prompt}</p>
              <p className="mt-2 whitespace-pre-wrap">
                <strong>Your answer (OCR): </strong>
                {q.studentAnswer || 'No answer found.'}
              </p>
              <p className="mt-2">{q.feedback}</p>
              <p className="mt-2 whitespace-pre-wrap">
                <strong>Correct reasoning: </strong>
                {q.solution}
              </p>
            </details>
          ))}
        </section>
      )}
      <div className="grid grid-cols-1 divide-y divide-slate-200 border-t border-slate-200 bg-slate-50/70 @xl:grid-cols-2 @xl:divide-x @xl:divide-y-0">
        <div className="flex items-center justify-between gap-3 px-5 py-3">
          <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-800">
            <AgentReadIcon className="h-3.5 w-3.5 text-teal-700" />
            Assistant Reading
          </span>
          {assessment.submission?.status === 'reviewed' && onAskAgentRead ? (
            <button
              type="button"
              onClick={() => onAskAgentRead(assessment)}
              className="rounded border border-teal-600 bg-white px-2.5 py-1 text-[11px] font-semibold text-teal-700 transition hover:bg-teal-50"
            >
              Read PDF in chat
            </button>
          ) : (
            <span className="rounded border border-teal-200 bg-teal-50 px-2 py-0.5 text-[10.5px] font-semibold text-teal-800">
              Enabled
            </span>
          )}
        </div>

        <div className="flex items-center justify-between gap-3 px-5 py-3">
          <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-700">
            <TeacherApprovalIcon className="h-3.5 w-3.5 text-slate-500" />
            Teacher Approval
          </span>
          <span className="rounded border border-slate-200 bg-slate-100 px-2 py-0.5 text-[10.5px] font-semibold text-slate-600">
            Upcoming
          </span>
        </div>
      </div>
    </section>
  )
}
