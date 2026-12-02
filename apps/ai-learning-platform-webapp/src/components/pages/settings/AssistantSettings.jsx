import { useState } from 'react'
import SelectDropdown from '../../ui/dropdown/SelectDropdown.jsx'
const inputClass =
  'w-full rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-sm text-slate-900 outline-none focus:border-brand focus:ring-2 focus:ring-brand/10'
export default function AssistantSettings({ configuration }) {
  const { settings, loading, error, busy, update } = configuration
  const [provider, setProvider] = useState(
      settings.provider || settings.providers[0]?.id || 'openai',
    ),
    [key, setKey] = useState(''),
    [tavily, setTavily] = useState(''),
    [clearTavily, setClearTavily] = useState(false),
    [instructions, setInstructions] = useState(settings.customInstructions),
    [includePrivate, setIncludePrivate] = useState(
      settings.includePrivateDocuments,
    ),
    [notice, setNotice] = useState('')
  const connection = settings.connections.find((c) => c.provider === provider),
    registry = settings.providers.find((p) => p.id === provider)
  const perform = async (action, message) => {
    setNotice('')
    try {
      await action()
      setNotice(message)
    } catch {
      /* The shared configuration error is displayed below. */
    }
  }
  const connect = () =>
    perform(async () => {
      try {
        await update('/assistant/settings/providers/' + provider, {
          method: 'PUT',
          body: key ? { key } : {},
          signal: AbortSignal.timeout(85000),
        })
      } finally {
        setKey('')
      }
    }, 'Available models updated. Choose the model you want to use.')
  const save = (event) => {
    event.preventDefault()
    perform(async () => {
      try {
        await update('/assistant/settings', {
          method: 'PUT',
          body: {
            version: settings.version,
            customInstructions: instructions,
            includePrivateDocuments: includePrivate,
            ...(tavily ? { tavilyKey: tavily } : {}),
            clearTavily,
          },
        })
        setClearTavily(false)
      } finally {
        setTavily('')
      }
    }, 'Your assistant configuration is saved.')
  }
  if (loading)
    return (
      <div className="p-8 text-sm text-slate-500">
        Loading assistant settings…
      </div>
    )
  return (
    <div className="mx-auto w-full max-w-2xl space-y-7 p-6 sm:p-8">
      <div>
        <p className="text-xs font-semibold tracking-widest text-brand uppercase">
          Your learning assistant
        </p>
        <h1 className="mt-2 font-display text-2xl font-semibold text-slate-900">
          Make it your own.
        </h1>
        <p className="mt-2 text-sm leading-relaxed text-slate-500">
          Connect your provider, choose a model, and tell your assistant how you
          like to learn.
        </p>
      </div>
      {error && (
        <p
          role="alert"
          className="rounded-xl bg-rose-50 p-3 text-sm text-rose-700"
        >
          {error}
        </p>
      )}
      {notice && (
        <p
          role="status"
          className="rounded-xl bg-emerald-50 p-3 text-sm text-emerald-800"
        >
          {notice}
        </p>
      )}
      <section className="space-y-4 rounded-2xl border border-slate-200 p-5">
        <h2 className="text-base font-semibold text-slate-900">
          AI provider & model
        </h2>
        <label className="block space-y-2 text-sm text-slate-700">
          <span>Provider</span>
          <SelectDropdown
            aria-label="AI provider"
            required
            options={settings.providers.map((p) => ({
              value: p.id,
              label: p.name,
            }))}
            value={provider}
            onChange={(value) => {
              setProvider(value)
              setKey('')
              setNotice('')
            }}
            allowSearch
            disabled={busy}
          />
        </label>
        {registry?.requiresKey && (
          <label className="block space-y-2 text-sm text-slate-700">
            <span>
              Provider API key{' '}
              {connection && (
                <span className="text-xs text-emerald-700">
                  · Saved securely
                </span>
              )}
            </span>
            <input
              className={inputClass}
              type="password"
              autoComplete="off"
              spellCheck={false}
              aria-label="Provider API key"
              maxLength={4096}
              value={key}
              onChange={(e) => setKey(e.target.value)}
              placeholder={
                connection
                  ? 'Leave blank to keep your saved key'
                  : 'Enter your provider API key'
              }
            />
          </label>
        )}
        <div className="flex flex-wrap gap-3">
          <button
            type="button"
            disabled={
              busy || (!connection && registry?.requiresKey && !key.trim())
            }
            onClick={connect}
            className="rounded-xl bg-brand px-4 py-2.5 text-sm font-semibold text-white disabled:opacity-50"
          >
            {busy
              ? 'Please wait…'
              : connection
                ? 'Refresh models'
                : 'Connect & fetch models'}
          </button>
          {connection && (
            <button
              type="button"
              disabled={busy}
              className="px-2 text-sm text-rose-600"
              onClick={() =>
                perform(
                  () =>
                    update('/assistant/settings/providers/' + provider, {
                      method: 'DELETE',
                      body: {},
                    }),
                  'Provider disconnected.',
                )
              }
            >
              Disconnect provider
            </button>
          )}
        </div>
        {connection && (
          <label className="block space-y-2 text-sm text-slate-700">
            <span>Model</span>
            <SelectDropdown
              aria-label="Assistant model"
              required
              options={connection.models.map((m) => ({
                value: m.id,
                label: m.name,
              }))}
              value={settings.provider === provider ? settings.model : null}
              allowSearch
              placeholder="Choose an available model"
              disabled={busy}
              onChange={(model) =>
                perform(
                  () =>
                    update('/assistant/model', {
                      method: 'PATCH',
                      body: { provider, model, version: settings.version },
                    }),
                  'Model selected.',
                )
              }
            />
          </label>
        )}
        <p className="text-xs leading-relaxed text-slate-500">
          Models are fetched directly with your key. Chat messages and retrieved
          textbook passages are sent to the provider you select. Saved keys are
          encrypted and are never returned to your browser.
        </p>
      </section>
      <form onSubmit={save} className="space-y-5">
        <label className="block space-y-2 text-sm text-slate-700">
          <span className="font-semibold">Custom instructions</span>
          <textarea
            className={inputClass + ' min-h-32 resize-y'}
            maxLength={8000}
            value={instructions}
            onChange={(e) => setInstructions(e.target.value)}
            placeholder="For example: explain with everyday examples, then ask me a practice question."
          />
          <span className="block text-right text-xs text-slate-400">
            {instructions.length.toLocaleString()} / 8,000
          </span>
        </label>
        <div className="space-y-3 rounded-2xl border border-slate-200 p-5">
          <label className="block space-y-2 text-sm text-slate-700">
            <span className="font-semibold">
              Tavily web search key{' '}
              {settings.tavilyConfigured && (
                <span className="text-xs text-emerald-700">
                  · Saved securely
                </span>
              )}
            </span>
            <input
              type="password"
              autoComplete="off"
              spellCheck={false}
              className={inputClass}
              aria-label="Tavily API key"
              maxLength={4096}
              value={tavily}
              onChange={(e) => {
                setTavily(e.target.value)
                setClearTavily(false)
              }}
              placeholder={
                settings.tavilyConfigured
                  ? 'Leave blank to keep your saved key'
                  : 'Optional · enter your Tavily API key'
              }
            />
          </label>
          <p className="text-xs leading-relaxed text-slate-500">
            Used by syllabus discovery jobs to find publisher resources. Your
            chat assistant does not browse or download books.
          </p>
          {settings.tavilyConfigured && (
            <label className="flex items-center gap-2 text-sm text-slate-600">
              <input
                type="checkbox"
                checked={clearTavily}
                onChange={(e) => {
                  setClearTavily(e.target.checked)
                  setTavily('')
                }}
              />
              Remove saved Tavily key
            </label>
          )}
        </div>
        <label className="flex items-start gap-3 rounded-xl bg-slate-50 p-4 text-sm text-slate-700">
          <input
            className="mt-1"
            type="checkbox"
            checked={includePrivate}
            onChange={(e) => setIncludePrivate(e.target.checked)}
          />
          <span>
            Use my private and shared learning documents in chat
            <span className="mt-1 block text-xs leading-relaxed text-slate-500">
              Allow relevant excerpts and background summaries to be sent to
              your selected AI provider. Public, approved learning resources are
              available by default.
            </span>
          </span>
        </label>
        <button
          disabled={busy}
          className="rounded-xl bg-brand px-5 py-2.5 text-sm font-semibold text-white disabled:opacity-50"
          type="submit"
        >
          {busy ? 'Saving…' : 'Save preferences'}
        </button>
      </form>
    </div>
  )
}
