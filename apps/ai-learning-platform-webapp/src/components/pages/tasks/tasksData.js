export const STATUS_FILTERS = [
  { id: 'all', label: 'All' },
  { id: 'ready', label: 'Assigned' },
  { id: 'draft', label: 'Drafts' },
  { id: 'submitted', label: 'Submitted' },
  { id: 'overdue', label: 'Past due' },
]

export const STATUS_META = {
  grading: {
    label: 'Grading',
    shortLabel: 'Grading',
    dotClass: 'bg-amber-600',
    pillClass: 'border-amber-200 bg-amber-50 text-amber-800',
  },
  ready: {
    label: 'Assigned',
    shortLabel: 'Assigned',
    dotClass: 'bg-emerald-600',
    pillClass: 'border-emerald-200 bg-emerald-50 text-emerald-700',
  },
  draft: {
    label: 'Draft saved',
    shortLabel: 'Draft',
    dotClass: 'bg-slate-600',
    pillClass: 'border-slate-300 bg-slate-100 text-slate-700',
  },
  submitted: {
    label: 'Submitted in-app',
    shortLabel: 'Submitted',
    dotClass: 'bg-emerald-700',
    pillClass: 'border-emerald-600 bg-emerald-600 text-white',
  },
}

export const CONFIDENCE_OPTIONS = [
  { id: 'clear', label: 'Clear & confident' },
  { id: 'review', label: 'Mostly clear' },
  { id: 'unsure', label: 'Need tutor follow-up' },
]

export const INITIAL_TASKS = []
