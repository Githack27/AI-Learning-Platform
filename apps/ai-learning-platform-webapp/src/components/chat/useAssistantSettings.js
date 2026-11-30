import { useEffect, useState } from 'react'
import { api } from '../../lib/api.js'
const empty = {
  providers: [],
  connections: [],
  provider: null,
  model: null,
  customInstructions: '',
  tavilyConfigured: false,
  includePrivateDocuments: false,
  version: 0,
}
export function useAssistantSettings() {
  const [settings, setSettings] = useState(empty),
    [loading, setLoading] = useState(true),
    [error, setError] = useState(''),
    [busy, setBusy] = useState(false)
  useEffect(() => {
    let active = true
    api('/assistant/settings')
      .then((data) => {
        if (active && data?.connections) setSettings(data)
      })
      .catch((e) => {
        if (active) setError(e.message)
      })
      .finally(() => {
        if (active) setLoading(false)
      })
    return () => {
      active = false
    }
  }, [])
  const update = async (path, options) => {
    setBusy(true)
    setError('')
    try {
      const data = await api(path, options)
      setSettings(data)
      return data
    } catch (e) {
      setError(e.message)
      throw e
    } finally {
      setBusy(false)
    }
  }
  return { settings, loading, error, busy, update, setError }
}
