import { useEffect, useState } from 'react'
import { api } from '../../../lib/api.js'
import { Field } from '../../ui/Field.jsx'
import { ArrowLeftIcon, ArrowUpRightIcon } from '../../ui/Icons.jsx'
import SelectDropdown from '../../ui/dropdown/SelectDropdown.jsx'
import { buttonClass } from './SyllabusPage.jsx'

function ResultReview({ result, onAction }) {
  const [confirmed, setConfirmed] = useState(false)
  const [type, setType] = useState(
    result.criteria.resourceTypes?.[0] || 'SYLLABUS',
  )
  return (
    <article className="space-y-3 rounded-xl border border-slate-200 p-4">
      <a
        href={result.result_url}
        target="_blank"
        rel="noopener noreferrer"
        className="group/link inline-flex items-center gap-1.5 text-sm font-semibold text-brand hover:underline"
      >
        <span>{result.result_title}</span>
        <ArrowUpRightIcon className="h-4 w-4 transition-transform duration-150 group-hover/link:translate-x-0.5 group-hover/link:-translate-y-0.5" />
      </a>
      <p className="text-xs text-slate-500">
        {result.result_domain} · {result.search_provider} ·{' '}
        {result.criteria.academicYear} · Class {result.criteria.grade}
      </p>
      <p className="text-xs leading-5 text-slate-600">
        {result.result_snippet}
      </p>
      {result.metadata.warnings?.map((warning) => (
        <p key={warning} className="text-xs text-amber-700">
          {warning}
        </p>
      ))}
      <SelectDropdown
        label="Resource classification"
        value={type}
        onChange={setType}
        options={[
          'SYLLABUS',
          'TEXTBOOK',
          'REFERENCE_BOOK',
          'STUDY_MATERIAL',
          'QUESTION_PAPER',
          'LEARNING_RESOURCE',
          'OTHER',
        ].map((value) => ({ value, label: value.replaceAll('_', ' ') }))}
      />
      <label className="flex gap-2 text-xs leading-5 text-slate-600">
        <input
          type="checkbox"
          checked={confirmed}
          onChange={(event) => setConfirmed(event.target.checked)}
        />
        I checked the original publisher, class, subject, medium and academic
        year.
      </label>
      <div className="flex flex-wrap gap-2">
        <button
          type="button"
          className={buttonClass}
          disabled={!confirmed || result.verification_status === 'VERIFIED'}
          onClick={() =>
            onAction(`/admin/discovery/results/${result.id}/publish-link`, {
              identityConfirmed: true,
              metadataConfirmed: true,
              resourceType: type,
            })
          }
        >
          Publish reviewed link
        </button>
        <button
          type="button"
          className="rounded-xl border border-slate-200 px-3 py-2 text-xs font-semibold text-slate-600"
          onClick={() =>
            onAction(`/admin/discovery/results/${result.id}/ingest`, {})
          }
        >
          Queue document acquisition
        </button>
      </div>
      <p className="text-[11px] leading-5 text-slate-400">
        Acquisition requires a verified source with recorded download
        permission. Link-only publishers are never copied.
      </p>
    </article>
  )
}
function DocumentReview({ document, onAction }) {
  const [classification, setClassification] = useState(
    JSON.stringify(document.classification||{documentType:document.document_type,board:null,grade:null,academicYear:null,medium:null,publisher:null,edition:null,nodes:[]}, null, 2),
  )
  const [metadata, setMetadata] = useState(false)
  const [rights, setRights] = useState(false)
  const [notes, setNotes] = useState('')
  const [criteria, setCriteria] = useState('')
  const [error, setError] = useState('')
  function review(decision) {
    try {
      setError('')
      const body = {
        decision,
        notes,
        metadataConfirmed: metadata,
        rightsConfirmed: rights,
      }
      if (classification && classification !== 'null')
        body.classification = JSON.parse(classification)
      if (criteria) body.criteria = JSON.parse(criteria)
      onAction(`/admin/knowledge/documents/${document.id}/review`, body)
    } catch {
      setError('Enter valid structured JSON before submitting.')
    }
  }
  return (
    <article className="space-y-3 rounded-xl border border-slate-200 p-4">
      <h3 className="text-sm font-semibold text-slate-800">{document.title}</h3>
      <p className="text-xs text-slate-500">
        {document.visibility} · {document.status} · version{' '}
        {document.checksum?.slice(0, 12)}
      </p>
      <a
        href={`/api/knowledge/documents/${document.id}/file`}
        className="text-xs font-semibold text-brand"
      >
        Download original document
      </a>
      {document.warnings.map((warning) => (
        <p className="text-xs text-amber-700" key={warning}>
          {warning}
        </p>
      ))}
      <details>
        <summary className="cursor-pointer text-xs font-semibold text-slate-600">
          Extracted text and source references
        </summary>
        {document.extraction?.sections.slice(0, 5).map((section, index) => (
          <div
            key={index}
            className="mt-2 rounded-lg bg-slate-50 p-3 text-xs leading-6 whitespace-pre-wrap"
          >
            <strong>
              {section.page
                ? `Page / slide ${section.page}`
                : 'No page number available'}
            </strong>
            <p>{section.text.slice(0, 7000)}</p>
          </div>
        ))}
      </details>
      {document.status === 'REVIEW_REQUIRED' && (
        <>
          <label className="block text-xs font-semibold text-slate-600">
            Review or correct extracted structure
            <textarea
              aria-label={`Structure for ${document.title}`}
              className="mt-2 min-h-36 w-full rounded-lg border border-slate-200 p-3 font-mono text-xs"
              value={classification}
              onChange={(event) => setClassification(event.target.value)}
            />
          </label>
          <label className="block text-xs font-semibold text-slate-600">
            Curriculum metadata (optional JSON)
            <textarea
              aria-label={`Curriculum metadata for ${document.title}`}
              className="mt-2 w-full rounded-lg border border-slate-200 p-3 font-mono text-xs"
              placeholder={
                '{"boardCode":"CBSE","grade":"10","academicYear":"2026-27","language":"English"}'
              }
              value={criteria}
              onChange={(event) => setCriteria(event.target.value)}
            />
          </label>
          <Field
            label="Review notes"
            value={notes}
            onChange={(event) => setNotes(event.target.value)}
            maxLength={2000}
          />
          <label className="flex gap-2 text-xs leading-5 text-slate-600">
            <input
              type="checkbox"
              checked={metadata}
              onChange={(event) => setMetadata(event.target.checked)}
            />
            I verified identity, completeness, metadata and source evidence.
          </label>
          {document.visibility === 'GLOBAL' && (
            <label className="flex gap-2 text-xs leading-5 text-slate-600">
              <input
                type="checkbox"
                checked={rights}
                onChange={(event) => setRights(event.target.checked)}
              />
              The recorded license permits global redistribution of this copy.
            </label>
          )}
          {error && (
            <p role="alert" className="text-xs text-rose-700">
              {error}
            </p>
          )}
          <div className="flex gap-2">
            <button
              type="button"
              className={buttonClass}
              disabled={
                !metadata || (document.visibility === 'GLOBAL' && !rights)
              }
              onClick={() => review('APPROVE')}
            >
              Approve document
            </button>
            <button
              type="button"
              className="rounded-xl border border-rose-200 px-3 py-2 text-xs font-semibold text-rose-700"
              onClick={() => review('REJECT')}
            >
              Reject
            </button>
          </div>
        </>
      )}
    </article>
  )
}
export default function KnowledgeAdmin({ criteria, onBack }) {
  const [data, setData] = useState(null)
  const [message, setMessage] = useState('')
  const [tab, setTab] = useState('discovery')
  const [source, setSource] = useState({
    name: '',
    url: '',
    licenseName: '',
    licenseUrl: '',
    allowDownload: false,
    identityConfirmed: false,
  })
  async function refresh() {
    try {
      setData(await api('/admin/knowledge'))
    } catch (error) {
      setMessage(error.message)
    }
  }
  useEffect(() => {
    refresh()
  }, [])
  useEffect(() => {
    if (
      !data?.jobs.some((job) =>
        [
          'PENDING',
          'DISCOVERING',
          'DOWNLOADING',
          'EXTRACTING',
          'CLASSIFYING',
        ].includes(job.status),
      )
    )
      return
    const timer = setInterval(refresh, 4000)
    return () => clearInterval(timer)
  }, [data])
  async function action(path, body) {
    setMessage('')
    try {
      const result = await api(path, { method: 'POST', body })
      setMessage(result.message || 'Saved.')
      await refresh()
    } catch (error) {
      setMessage(error.message)
    }
  }
  return (
    <div className="space-y-5 p-5 sm:p-8">
      <button
        type="button"
        className="inline-flex items-center gap-1.5 text-sm font-semibold text-brand hover:underline"
        onClick={onBack}
      >
        <ArrowLeftIcon />
        Back to syllabus
      </button>
      <div>
        <p className="text-[11px] font-semibold tracking-widest text-brand uppercase">
          Knowledge administration
        </p>
        <h1 className="mt-2 font-display text-2xl font-semibold text-slate-900">
          Review before publishing.
        </h1>
        <p className="mt-2 text-sm leading-6 text-slate-500">
          Publisher identity, document metadata and usage rights are separate
          checks.
        </p>
      </div>
      {message && (
        <p
          role="status"
          className="rounded-xl bg-indigo-50 p-3 text-sm text-indigo-800"
        >
          {message}
        </p>
      )}
      {data && (
        <>
          <div className="grid grid-cols-3 gap-3">
            {[
              [
                'Candidates',
                data.results.filter(
                  (row) => row.verification_status === 'CANDIDATE',
                ).length,
              ],
              [
                'Awaiting review',
                data.documents.filter((row) => row.status === 'REVIEW_REQUIRED')
                  .length,
              ],
              [
                'Failed jobs',
                data.jobs.filter((row) => row.status === 'FAILED').length,
              ],
            ].map(([label, count]) => (
              <div
                key={label}
                className="rounded-xl border border-slate-200 bg-white p-4"
              >
                <p className="text-xl font-semibold text-slate-800">{count}</p>
                <p className="mt-1 text-xs text-slate-500">{label}</p>
              </div>
            ))}
          </div>
          <div className="flex flex-wrap gap-2">
            {['discovery', 'jobs', 'documents', 'sources'].map((id) => (
              <button
                type="button"
                className={`rounded-lg px-3 py-2 text-xs font-semibold ${tab === id ? 'bg-brand text-white' : 'bg-slate-100 text-slate-600'}`}
                key={id}
                onClick={() => setTab(id)}
              >
                {id[0].toUpperCase() + id.slice(1)}
              </button>
            ))}
          </div>
          {tab === 'discovery' && (
            <div className="space-y-3">
              <button
                type="button"
                className={buttonClass}
                disabled={!criteria}
                onClick={() => action('/admin/discovery/search', criteria)}
              >
                Discover for selected curriculum
              </button>
              <p className="text-xs text-slate-500">
                {criteria
                  ? `${criteria.boardCode} · Class ${criteria.grade} · ${criteria.academicYear} · ${criteria.language}`
                  : 'Choose curriculum filters in Syllabus first.'}
              </p>
              {data.results.map((result) => (
                <ResultReview
                  key={result.id}
                  result={result}
                  onAction={action}
                />
              ))}
            </div>
          )}
          {tab === 'jobs' && (
            <ul className="space-y-3">
              {data.jobs.map((job) => (
                <li
                  key={job.id}
                  className="rounded-xl border border-slate-200 p-4 text-xs"
                >
                  <p className="font-semibold text-slate-700">
                    {job.kind} · {job.status}
                  </p>
                  <p className="mt-2 text-slate-500">
                    {job.processing_stage} · attempts {job.retry_count + 1}
                  </p>
                  {job.error_message && (
                    <p className="mt-2 text-rose-700">{job.error_message}</p>
                  )}
                  {job.status === 'FAILED' && (
                    <button
                      type="button"
                      className="mt-3 font-semibold text-brand"
                      onClick={() =>
                        action(`/admin/ingestion/jobs/${job.id}/retry`, {})
                      }
                    >
                      Retry job
                    </button>
                  )}
                </li>
              ))}
            </ul>
          )}
          {tab === 'documents' && (
            <div className="space-y-4">
              {data.documents.map((document) => (
                <DocumentReview
                  key={document.id}
                  document={document}
                  onAction={action}
                />
              ))}
            </div>
          )}
          {tab === 'sources' && (
            <>
              <form
                className="space-y-3 rounded-xl border border-slate-200 p-4"
                onSubmit={(event) => {
                  event.preventDefault()
                  action('/admin/knowledge/sources', {
                    ...source,
                    boardCodes: criteria ? [criteria.boardCode] : ['*'],
                    licenseName: source.licenseName || undefined,
                    licenseUrl: source.licenseUrl || undefined,
                  })
                }}
              >
                <h2 className="text-sm font-semibold text-slate-800">
                  Register a verified publisher
                </h2>
                {[
                  ['name', 'Publisher name'],
                  ['url', 'Official source URL'],
                  ['licenseName', 'License name'],
                  ['licenseUrl', 'License URL'],
                ].map(([key, label]) => (
                  <Field
                    key={key}
                    label={label}
                    type={key.toLowerCase().includes('url') ? 'url' : 'text'}
                    required={key === 'name' || key === 'url'}
                    value={source[key]}
                    onChange={(event) =>
                      setSource((previous) => ({
                        ...previous,
                        [key]: event.target.value,
                      }))
                    }
                  />
                ))}
                <label className="flex gap-2 text-xs text-slate-600">
                  <input
                    type="checkbox"
                    checked={source.identityConfirmed}
                    onChange={(event) =>
                      setSource((previous) => ({
                        ...previous,
                        identityConfirmed: event.target.checked,
                      }))
                    }
                  />
                  I verified this publisher's identity.
                </label>
                <label className="flex gap-2 text-xs text-slate-600">
                  <input
                    type="checkbox"
                    checked={source.allowDownload}
                    onChange={(event) =>
                      setSource((previous) => ({
                        ...previous,
                        allowDownload: event.target.checked,
                      }))
                    }
                  />
                  The recorded license permits document acquisition and storage.
                </label>
                <button
                  className={buttonClass}
                  disabled={!source.identityConfirmed}
                >
                  Add publisher
                </button>
              </form>
              <ul className="space-y-2">
                {data.sources.map((row) => (
                  <li
                    key={row.id}
                    className="rounded-xl border border-slate-200 p-4 text-xs"
                  >
                    <a
                      href={row.source_url}
                      className="group/link inline-flex items-center gap-1 font-semibold text-brand hover:underline"
                      target="_blank"
                      rel="noopener noreferrer"
                    >
                      <span>{row.name}</span>
                      <ArrowUpRightIcon className="h-3.5 w-3.5 transition-transform duration-150 group-hover/link:translate-x-0.5 group-hover/link:-translate-y-0.5" />
                    </a>
                    <p className="mt-2 text-slate-500">
                      {row.access_mode.replaceAll('_', ' ')} ·{' '}
                      {row.credibility_status} · {row.board_codes.join(', ')}
                    </p>
                  </li>
                ))}
              </ul>
            </>
          )}
        </>
      )}
    </div>
  )
}
