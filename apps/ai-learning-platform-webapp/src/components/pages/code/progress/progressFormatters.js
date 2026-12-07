import { CODE_LANGUAGES } from '../codeLanguages.js'

const LANGUAGE_MAP = new Map(
  CODE_LANGUAGES.map((entry) => [entry.id, entry.label]),
)

export const DIFFICULTY_STYLES = {
  Easy: {
    badge: 'bg-emerald-50 text-emerald-700 border-emerald-200/80',
    bar: 'bg-emerald-500',
    dot: 'bg-emerald-500',
    ring: 'ring-emerald-200',
  },
  Medium: {
    badge: 'bg-sky-50 text-sky-700 border-sky-200/80',
    bar: 'bg-sky-500',
    dot: 'bg-sky-500',
    ring: 'ring-sky-200',
  },
  Hard: {
    badge: 'bg-amber-50 text-amber-800 border-amber-200/80',
    bar: 'bg-amber-500',
    dot: 'bg-amber-500',
    ring: 'ring-amber-200',
  },
  Professional: {
    badge: 'bg-violet-50 text-violet-700 border-violet-200/80',
    bar: 'bg-violet-500',
    dot: 'bg-violet-500',
    ring: 'ring-violet-200',
  },
}

export function difficultyStyle(difficulty) {
  return (
    DIFFICULTY_STYLES[difficulty] || {
      badge: 'bg-slate-100 text-slate-700 border-slate-200',
      bar: 'bg-slate-500',
      dot: 'bg-slate-400',
      ring: 'ring-slate-200',
    }
  )
}

export function languageLabel(id) {
  if (!id) return ''
  return LANGUAGE_MAP.get(id) || id
}

export function formatMemory(peakKiB) {
  if (peakKiB == null || !Number.isFinite(Number(peakKiB))) return null
  const value = Number(peakKiB)
  if (value < 1024) return `${Math.round(value)} KiB`
  return `${(value / 1024).toFixed(1)} MiB`
}

export function formatRuntime(runtimeMs) {
  if (runtimeMs == null || !Number.isFinite(Number(runtimeMs))) return null
  return `${Math.round(Number(runtimeMs))} ms`
}

export function formatCountdown(iso, now = Date.now()) {
  if (!iso) return ''
  const diffMs = new Date(iso).getTime() - now
  if (!Number.isFinite(diffMs) || diffMs <= 0) return 'Refreshing soon'
  const totalMinutes = Math.floor(diffMs / 60000)
  const days = Math.floor(totalMinutes / (60 * 24))
  const hours = Math.floor((totalMinutes % (60 * 24)) / 60)
  if (days > 0) return `${days}d ${hours}h left`
  if (hours > 0) return `${hours}h ${totalMinutes % 60}m left`
  return `${Math.max(1, totalMinutes)}m left`
}

export function formatShortDateTime(iso) {
  if (!iso) return ''
  const parsed = new Date(iso)
  if (Number.isNaN(parsed.getTime())) return ''
  return new Intl.DateTimeFormat(undefined, {
    day: 'numeric',
    month: 'short',
    hour: 'numeric',
    minute: '2-digit',
  }).format(parsed)
}
