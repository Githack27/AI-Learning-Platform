import { useEffect, useState } from 'react'
import { api } from '../../../lib/api.js'
export default function PrivateLibrary() {
  const [documents, setDocuments] = useState([])
  const [message, setMessage] = useState('')
  const [busy, setBusy] = useState(false)
  async function load() {
    try {
      setDocuments(await api('/knowledge/library'))
    } catch (error) {
      setMessage(error.message)
    }
  }
  useEffect(() => {
    load()
  }, [])
  async function upload(event) {
    const file = event.target.files?.[0]
    if (!file) return
    if (file.size > 20 * 1024 * 1024) {
      setMessage('Choose a document smaller than 20 MB.')
      event.target.value = ''
      return
    }
    setBusy(true)
    setMessage('')
    try {
      const content = await new Promise((resolve, reject) => {
        const reader = new FileReader()
        reader.onload = () => resolve(reader.result.split(',')[1])
        reader.onerror = reject
        reader.readAsDataURL(file)
      })
      await api('/knowledge/uploads', {
        method: 'POST',
        signal: AbortSignal.timeout(60000),
        body: {
          title: file.name,
          filename: file.name,
          mime: file.type || 'text/plain',
          content,
        },
      })
      setMessage('Your private document is queued for processing.')
      await load()
    } catch (error) {
      setMessage(error.message)
    } finally {
      setBusy(false)
      event.target.value = ''
    }
  }
  return (
    <section
      className="rounded-2xl border border-slate-200 bg-white p-5"
      aria-label="Private document library"
    >
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-sm font-semibold text-slate-800">
            Your private library
          </h2>
          <p className="mt-1 text-xs leading-5 text-slate-500">
            Add your own learning materials. They stay private unless you
            explicitly share them.
          </p>
        </div>
        <label className="cursor-pointer rounded-lg border border-slate-200 px-3 py-2 text-xs font-semibold text-brand">
          {busy ? 'Uploading…' : 'Add document'}
          <input
            aria-label="Upload private document"
            type="file"
            className="sr-only"
            accept=".pdf,.docx,.pptx,.txt,.html"
            disabled={busy}
            onChange={upload}
          />
        </label>
      </div>
      {message && (
        <p role="status" className="mt-3 text-xs text-slate-600">
          {message}
        </p>
      )}
      <ul className="mt-3 space-y-2">
        {documents.map((document) => (
          <li
            key={document.id}
            className="flex flex-wrap justify-between gap-2 border-t border-slate-100 pt-3 text-xs"
          >
            <a
              className="font-medium text-brand hover:underline"
              href={`/api/knowledge/documents/${document.id}/file`}
            >
              {document.title}
            </a>
            <span className="text-slate-500">
              {document.status.replaceAll('_', ' ').toLowerCase()}
            </span>
            <button
              type="button"
              disabled={busy}
              className="text-brand hover:underline disabled:opacity-50"
              onClick={async () => {
                setBusy(true)
                try {
                  await api(`/assistant/documents/${document.id}/summary`, {
                    method: 'POST',
                    body: {},
                  })
                  setMessage(
                    'Document context preparation queued. Your selected model will summarize extracted text.',
                  )
                } catch (error) {
                  setMessage(error.message)
                } finally {
                  setBusy(false)
                }
              }}
            >
              Prepare chat context
            </button>
          </li>
        ))}
      </ul>
    </section>
  )
}
