import { useEffect, useState, useRef } from 'react'
import { api } from '../../../lib/api.js'
import SelectDropdown from '../../ui/dropdown/SelectDropdown.jsx'
import { Field } from '../../ui/Field.jsx'
import { ArrowUpRightIcon } from '../../ui/Icons.jsx'
import KnowledgeAdmin from './KnowledgeAdmin.jsx'
import PrivateLibrary from './PrivateLibrary.jsx'

export const buttonClass =
  'inline-flex items-center justify-center gap-2 rounded-xl bg-brand px-4 py-2.5 text-sm font-semibold text-white transition hover:brightness-110 disabled:cursor-wait disabled:opacity-50'
export function ResourceCard({ resource }) {
  const files = resource.files || []
  const chapters = files.length
    ? files
    : (resource.metadata?.chapters || []).map((chapter, index) => ({
        ...chapter,
        position: index + 1,
        url: `/api/syllabus/resources/${resource.id}/files/${index + 1}`,
      }))
  const ready = files.filter((file) => file.status === 'READY').length
  const failed = files.filter((file) => file.status === 'FAILED').length
  const [preparing, setPreparing] = useState(false),
    [contextNotice, setContextNotice] = useState('')
  const prepareContext = async () => {
    setPreparing(true)
    try {
      await api(`/assistant/documents/${resource.source_document_id}/summary`, {
        method: 'POST',
        body: {},
      })
      setContextNotice(
        'Document summary queued. Relevant original pages will be retrieved for your questions.',
      )
    } catch (error) {
      setContextNotice(error.message)
    } finally {
      setPreparing(false)
    }
  }
  return (
    <article className="group rounded-2xl border border-slate-200 bg-white p-5 shadow-xs transition hover:border-indigo-200 hover:shadow-sm">
      <div className="mb-3 flex flex-wrap items-center gap-2 text-[11px] font-semibold tracking-wide">
        <span
          className={`rounded-md px-2 py-1 ${resource.resource_type === 'TEXTBOOK' ? 'bg-emerald-50 text-emerald-700' : 'bg-indigo-50 text-indigo-700'}`}
        >
          {resource.resource_type === 'TEXTBOOK' ? 'TEXTBOOKS' : 'SYLLABUS'}
        </span>
        <span className="text-slate-400">
          {resource.is_portal
            ? 'OFFICIAL PORTAL'
            : resource.metadata?.resolver
              ? 'VERIFIED PUBLISHER FILE'
              : 'REVIEWED RESOURCE'}
        </span>
      </div>
      <h3 className="m-0 font-display text-base font-semibold leading-snug text-slate-900">
        {resource.title}
      </h3>
      <p className="mt-2 text-xs leading-6 text-slate-500">
        {resource.description}
      </p>
      <p className="mt-3 flex flex-wrap gap-2 text-xs text-slate-500">
        <span>{resource.publisher}</span>
        {resource.academic_year !== 'ANY' && (
          <span>· {resource.academic_year}</span>
        )}
        {resource.grade !== 'ANY' && <span>· Class {resource.grade}</span>}
      </p>
      {resource.is_portal && (
        <p className="mt-2 text-xs leading-5 text-amber-700">
          {resource.resource_type === 'TEXTBOOK'
            ? 'Publisher catalogue. The platform resolves available book files for your class and medium in the background.'
            : 'Choose your class and medium on the publisher website. Check the edition before using it.'}
        </p>
      )}
      <a
        className="group/link mt-4 inline-flex items-center gap-1.5 text-sm font-semibold text-brand hover:underline"
        href={
          files[0]?.url ||
          (resource.source_document_id
            ? `/api/knowledge/documents/${resource.source_document_id}/file`
            : chapters.length ||
                /\.pdf(?:$|\?)/i.test(resource.external_url || '')
              ? `/api/syllabus/resources/${resource.id}/files/1`
              : resource.external_url)
        }
        target="_blank"
        rel="noopener noreferrer"
      >
        <span>
          {resource.is_portal
            ? 'Browse official source'
            : resource.metadata?.chapters?.length
              ? 'Open first chapter'
              : 'Open resource'}
        </span>
        <ArrowUpRightIcon className="h-4 w-4 transition-transform duration-150 group-hover/link:translate-x-0.5 group-hover/link:-translate-y-0.5" />
      </a>
      {resource.metadata?.downloadUrl && (
        <a
          className="mt-3 block text-sm font-semibold text-brand hover:underline"
          href={resource.metadata.downloadUrl}
          target="_blank"
          rel="noopener noreferrer"
        >
          Download complete book (ZIP)
        </a>
      )}
      {chapters.length > 1 && (
        <details className="mt-4 rounded-xl border border-slate-100 bg-slate-50 p-3">
          <summary className="cursor-pointer text-xs font-semibold text-slate-700">
            Read chapters ({chapters.length})
          </summary>
          <ol className="mt-3 max-h-56 space-y-2 overflow-auto text-xs">
            {chapters.map((chapter) => (
              <li key={chapter.position}>
                <a
                  className="text-brand hover:underline"
                  href={chapter.url}
                  target="_blank"
                  rel="noopener noreferrer"
                >
                  {chapter.title.startsWith(resource.title + ' — ')
                    ? chapter.title.slice(resource.title.length + 3)
                    : chapter.title}
                </a>
              </li>
            ))}
          </ol>
        </details>
      )}
      {!!files.length && (
        <p
          className={`mt-3 text-xs leading-5 ${failed ? 'text-amber-700' : 'text-slate-500'}`}
          role="status"
        >
          {ready === files.length
            ? 'Ready for your assistant. Relevant pages are retrieved automatically.'
            : `${ready} of ${files.length} PDFs ready for your assistant. ${failed ? `${failed} need another processing attempt.` : 'Preparing the remaining pages in the background.'}`}
        </p>
      )}
      {resource.source_document_id && !files.length && (
        <button
          type="button"
          disabled={preparing}
          onClick={prepareContext}
          className="mt-3 block text-xs font-semibold text-brand hover:underline disabled:opacity-50"
        >
          {preparing ? 'Preparing…' : 'Prepare chat context'}
        </button>
      )}
      {contextNotice && (
        <p role="status" className="mt-2 text-xs leading-5 text-slate-500">
          {contextNotice}
        </p>
      )}
    </article>
  )
}
export default function SyllabusPage({ onContextChange, teachingDetails }) {
  const [state, setState] = useState({
    loading: true,
    error: '',
    options: null,
    context: null,
  })
  const [filters, setFilters] = useState(null)
  const [data, setData] = useState({ loading: false, error: '', resources: [] })
  const [tab, setTab] = useState('all')
  const [notice, setNotice] = useState('')
  const [discovering, setDiscovering] = useState(false)
  const [jobId, setJobId] = useState(null)
  const [showAdmin, setShowAdmin] = useState(false)
  const [reload, setReload] = useState(0)
  const [resourceRevision, setResourceRevision] = useState(0),
    [textbookJob, setTextbookJob] = useState(null),
    [textbookNotice, setTextbookNotice] = useState('')
  const requestedCatalogues = useRef(new Set())
  useEffect(() => {
    onContextChange?.({
      syllabus: filters?.boardCode && filters?.grade ? filters : null,
      syllabusTab: tab,
      knowledgeAdmin: showAdmin,
    })
  }, [filters, tab, showAdmin, onContextChange])
  const processingMaterials = data.resources.some((resource) =>
    resource.files?.some((file) =>
      ['PENDING', 'PROCESSING'].includes(file.status),
    ),
  )
  useEffect(() => {
    if (!processingMaterials) return
    const timer = setInterval(() => {
      if (document.visibilityState === 'visible')
        setResourceRevision((value) => value + 1)
    }, 10000)
    return () => clearInterval(timer)
  }, [processingMaterials])
  useEffect(() => {
    const controller = new AbortController()
    Promise.all([
      api('/syllabus/context', { signal: controller.signal }),
      api('/onboarding/options', { signal: controller.signal }),
    ])
      .then(([context, options]) => {
        if (controller.signal.aborted) return
        setState({ loading: false, error: '', options, context })
        setFilters(context.criteria)
      })
      .catch((error) => {
        if (!controller.signal.aborted)
          setState({ loading: false, error: error.message })
      })
    return () => controller.abort()
  }, [reload])
  useEffect(() => {
    if (!filters?.boardCode || !filters.grade) return
    const controller = new AbortController()
    setData((previous) => ({ ...previous, loading: true, error: '' }))
    const { resourceTypes: _types, board: _board, ...query } = filters
    const timer = setTimeout(
      () =>
        api('/syllabus/resources?' + new URLSearchParams(query), {
          signal: controller.signal,
        })
          .then((result) => {
            if (!controller.signal.aborted)
              setData({
                loading: false,
                error: '',
                resources: result.resources,
                textbookCatalog: result.textbookCatalog,
                filterTag: JSON.stringify([
                  filters.boardCode,
                  filters.grade,
                  filters.academicYear,
                  filters.language.toLowerCase(),
                ]),
              })
          })
          .catch((error) => {
            if (!controller.signal.aborted)
              setData({ loading: false, error: error.message, resources: [] })
          }),
      300,
    )
    return () => {
      clearTimeout(timer)
      controller.abort()
    }
  }, [filters, reload, resourceRevision])
  useEffect(() => {
    const catalogue = data.textbookCatalog
    if (
      data.loading ||
      data.filterTag !==
        JSON.stringify([
          filters?.boardCode,
          filters?.grade,
          filters?.academicYear,
          filters?.language?.toLowerCase(),
        ])
    )
      return
    if (!catalogue?.supported || !filters) return
    if (['PENDING', 'RESOLVING'].includes(catalogue.status)) {
      setTextbookJob(catalogue.jobId)
      setTextbookNotice(
        'Finding book files on the official publisher site. Other learners will reuse these references.',
      )
      return
    }
    if (catalogue.status !== 'MISSING' && !catalogue.stale) return
    if (requestedCatalogues.current.has(catalogue.key)) return
    requestedCatalogues.current.add(catalogue.key)
    let active = true
    api('/syllabus/textbooks/resolve', { method: 'POST', body: filters })
      .then((result) => {
        if (!active) return
        setTextbookNotice(result.message)
        if (['PENDING', 'RESOLVING'].includes(result.status))
          setTextbookJob(result.id)
        else setResourceRevision((value) => value + 1)
      })
      .catch((error) => {
        if (active) setTextbookNotice(error.message)
      })
    return () => {
      active = false
    }
  }, [data, filters])
  useEffect(() => {
    setTextbookJob(null)
    setTextbookNotice('')
  }, [
    filters?.boardCode,
    filters?.grade,
    filters?.language,
    filters?.academicYear,
  ])
  useEffect(() => {
    if (!textbookJob) return
    const controller = new AbortController()
    let previousCount = 0
    const timer = setInterval(
      () =>
        api(`/knowledge/jobs/${textbookJob}`, { signal: controller.signal })
          .then((job) => {
            if (controller.signal.aborted) return
            const count = Number(
              /^VERIFIED_(\d+)_BOOKS$/.exec(job.processing_stage)?.[1] || 0,
            )
            if (count > previousCount) {
              previousCount = count
              setTextbookNotice(
                `${count} textbooks verified. Resolving the remaining books…`,
              )
              setResourceRevision((value) => value + 1)
            }
            if (['APPROVED', 'FAILED', 'REJECTED'].includes(job.status)) {
              setTextbookJob(null)
              setTextbookNotice(
                job.status === 'APPROVED'
                  ? 'Textbooks are ready in the shared library.'
                  : job.error_message ||
                      'This publisher could not be resolved. Existing references remain available.',
              )
              setResourceRevision((value) => value + 1)
            }
          })
          .catch((error) => {
            if (!controller.signal.aborted) {
              setTextbookNotice(error.message)
              setTextbookJob(null)
            }
          }),
      2500,
    )
    return () => {
      controller.abort()
      clearInterval(timer)
    }
  }, [textbookJob])
  useEffect(() => {
    if (!jobId) return
    const controller = new AbortController()
    const timer = setInterval(
      () =>
        api(`/knowledge/jobs/${jobId}`, { signal: controller.signal })
          .then((job) => {
            if (
              ['FAILED', 'REVIEW_REQUIRED', 'APPROVED', 'REJECTED'].includes(
                job.status,
              )
            ) {
              setJobId(null)
              setDiscovering(false)
              setNotice(
                job.status === 'FAILED'
                  ? job.error_message
                  : 'Search complete. New candidates are awaiting verification before they appear here.',
              )
            }
          })
          .catch((error) => {
            if (!controller.signal.aborted) {
              setNotice(error.message)
              setDiscovering(false)
              setJobId(null)
            }
          }),
      2500,
    )
    return () => {
      clearInterval(timer)
      controller.abort()
    }
  }, [jobId])
  async function discover() {
    setDiscovering(true)
    setNotice('')
    try {
      const result = await api('/syllabus/discover', {
        method: 'POST',
        body: filters,
      })
      setJobId(result.id)
      setNotice(result.message)
    } catch (error) {
      setNotice(error.message)
      setDiscovering(false)
    }
  }
  if (state.loading)
    return (
      <p className="p-8 text-sm text-slate-500" role="status">
        Finding your learning profile…
      </p>
    )
  if (state.error)
    return (
      <div className="p-8">
        <p role="alert" className="text-sm text-rose-700">
          {state.error}
        </p>
        <button
          type="button"
          className={buttonClass}
          onClick={() => setReload((value) => value + 1)}
        >
          Try again
        </button>
      </div>
    )
  const defaultFilters = {
    country: 'IN',
    boardCode: teachingDetails?.board_code ?? '',
    grade: '',
    educationLevel: 'SCHOOL',
    academicYear: `${new Date().getFullYear()}-${String((new Date().getFullYear() + 1) % 100).padStart(2, '0')}`,
    language: 'English',
    subject: teachingDetails?.subject ?? '',
    resourceTypes: ['SYLLABUS', 'TEXTBOOK'],
  }
  const current = filters || defaultFilters
  const change = (updates) => {
    setFilters((previous) => ({ ...defaultFilters, ...previous, ...updates }))
    setNotice('')
  }
  const resolvedSources = new Set(
    data.resources
      .filter(
        (resource) =>
          resource.resource_type === 'TEXTBOOK' && resource.metadata?.resolver,
      )
      .map((resource) => resource.source_id),
  )
  const visible = data.resources.filter(
    (resource) =>
      (tab === 'all' || resource.resource_type === tab) &&
      !(
        resource.is_portal &&
        resource.resource_type === 'TEXTBOOK' &&
        resolvedSources.has(resource.source_id)
      ),
  )
  if (showAdmin)
    return (
      <KnowledgeAdmin
        criteria={filters}
        onBack={() => {
          setShowAdmin(false)
          setReload((value) => value + 1)
        }}
      />
    )
  return (
    <div className="space-y-6 p-5 sm:p-8">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <p className="mb-2 text-[11px] font-semibold tracking-[.16em] text-brand uppercase">
            {teachingDetails ? 'Your teaching library' : 'Your learning library'}
          </p>
          <h1 className="font-display text-2xl font-semibold tracking-tight text-slate-900">
            {teachingDetails ? 'Syllabus and textbooks' : 'A clearer path through your studies.'}
          </h1>
          <p className="mt-2 max-w-xl text-sm leading-6 text-slate-500">
            {teachingDetails
              ? 'Find curriculum materials for the classes you teach.'
              : 'Your syllabus and textbooks, from the people who publish them. Explore beyond your curriculum whenever you like.'}
          </p>
        </div>
        {state.context.isAdmin && (
          <button
            type="button"
            className="rounded-lg border border-slate-200 px-3 py-2 text-xs font-semibold text-slate-600"
            onClick={() => setShowAdmin(true)}
          >
            Manage knowledge
          </button>
        )}
      </div>
      <section
        aria-label="Curriculum filters"
        className="space-y-4 rounded-2xl border border-slate-200 bg-white p-5"
      >
        <div className="flex items-center justify-between gap-3">
          <p className="text-xs font-semibold text-slate-600">
            {state.context.criteria
              ? 'Based on your learner profile'
              : 'Choose a curriculum to explore'}
          </p>
          {state.context.criteria && (
            <button
              type="button"
              className="text-xs font-semibold text-brand"
              onClick={() => setFilters({ ...state.context.criteria })}
            >
              Use my profile
            </button>
          )}
        </div>
        <SelectDropdown
          label="Education board"
          options={state.options.education_boards.map((board) => ({
            ...board,
            value: board.code,
            label: `${board.short_name || board.code} — ${board.name}`,
          }))}
          value={current.boardCode}
          onChange={(boardCode) => change({ boardCode })}
          allowSearch
          required
        />
        <div className="grid grid-cols-2 gap-4">
          <SelectDropdown
            label="Class / grade"
            options={state.options.school_classes.map((grade) => ({
              value: grade.code.replace('CLASS_', ''),
              label: grade.name,
            }))}
            value={current.grade}
            onChange={(grade) => change({ grade })}
            required
          />
          <Field
            label="Academic year"
            value={current.academicYear}
            placeholder="2026-27"
            pattern="20[0-9]{2}-[0-9]{2}"
            maxLength={7}
            onChange={(event) => change({ academicYear: event.target.value })}
          />
        </div>
        <div className="grid grid-cols-2 gap-4">
          <SelectDropdown
            label="Medium"
            options={state.options.languages.map((language) => ({
              value: language.name,
              label: language.name,
            }))}
            value={current.language}
            onChange={(language) => change({ language })}
            allowSearch
            required
          />
          <Field
            label="Subject"
            optional
            value={current.subject}
            placeholder="All subjects"
            maxLength={150}
            onChange={(event) => change({ subject: event.target.value })}
          />
        </div>
      </section>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div
          role="tablist"
          aria-label="Resource type"
          className="inline-flex gap-1 rounded-xl bg-slate-100 p-1"
        >
          {[
            ['all', 'All resources'],
            ['SYLLABUS', 'Syllabus'],
            ['TEXTBOOK', 'Textbooks'],
          ].map(([id, label]) => (
            <button
              type="button"
              key={id}
              role="tab"
              aria-selected={tab === id}
              className={`rounded-lg px-3 py-2 text-xs font-semibold ${tab === id ? 'bg-white text-brand shadow-xs' : 'text-slate-500 hover:text-slate-800'}`}
              onClick={() => setTab(id)}
            >
              {label}
            </button>
          ))}
        </div>
        <button
          type="button"
          className={buttonClass}
          disabled={
            discovering ||
            !filters?.boardCode ||
            !filters.grade ||
            !state.context.discoveryAvailable
          }
          onClick={discover}
        >
          {discovering ? 'Searching…' : 'Find more materials'}
        </button>
      </div>
      {!state.context.discoveryAvailable && (
        <p className="text-xs leading-5 text-slate-500">
          Add your Tavily key using the assistant settings icon to enable live
          discovery. You can use the official publisher libraries below.
        </p>
      )}
      {notice && (
        <p
          role="status"
          className="rounded-xl border border-indigo-100 bg-indigo-50 px-4 py-3 text-sm text-indigo-800"
        >
          {notice}
        </p>
      )}
      {textbookNotice && (
        <p
          role="status"
          className="rounded-xl border border-emerald-100 bg-emerald-50 px-4 py-3 text-sm text-emerald-900"
        >
          {textbookNotice}
        </p>
      )}
      {!textbookJob && data.textbookCatalog?.checkedAt && (
        <p className="text-xs text-slate-500">
          Shared textbook library · {data.textbookCatalog.resourceCount}{' '}
          verified books · Checked{' '}
          {new Date(data.textbookCatalog.checkedAt).toLocaleDateString('en-IN')}
          {data.textbookCatalog.status === 'FAILED'
            ? ' · Publisher resolution is temporarily unavailable.'
            : ''}
        </p>
      )}
      {data.error && (
        <p role="alert" className="text-sm text-rose-700">
          {data.error}
        </p>
      )}
      <section
        aria-label="Syllabus and textbooks"
        aria-busy={data.loading}
        className="grid grid-cols-1 gap-4 @xl:grid-cols-2"
      >
        {data.loading ? (
          <p role="status" className="py-8 text-sm text-slate-500">
            Loading reviewed resources…
          </p>
        ) : visible.length ? (
          visible.map((resource) => (
            <ResourceCard key={resource.id} resource={resource} />
          ))
        ) : (
          <div className="rounded-2xl border border-dashed border-slate-200 bg-slate-50 p-8 text-center">
            <p className="font-semibold text-slate-700">
              {filters
                ? 'No reviewed materials for these filters yet.'
                : 'Start with an education board and class.'}
            </p>
            <p className="mt-2 text-sm leading-6 text-slate-500">
              Try another subject or curriculum. Newly discovered materials
              appear after verification.
            </p>
          </div>
        )}
      </section>
      <PrivateLibrary />
    </div>
  )
}
