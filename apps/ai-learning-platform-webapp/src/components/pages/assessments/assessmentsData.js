export const ASSESSMENT_STATUS_FILTERS = [
  { id: 'all', label: 'All' },
  { id: 'new', label: 'New' },
  { id: 'active', label: 'Active' },
  { id: 'past_due', label: 'Past Due / Pending' },
  { id: 'submitted', label: 'Submitted' },
]

export const ASSESSMENT_STATUS_META = {
  new: {
    label: 'New',
    dotClass: 'bg-teal-600',
    pillClass: 'border-teal-200 bg-teal-50 text-teal-800',
  },
  active: {
    label: 'Active',
    dotClass: 'bg-teal-700',
    pillClass: 'border-teal-600 bg-white text-teal-700',
  },
  past_due: {
    label: 'Past Due / Pending',
    dotClass: 'bg-slate-700',
    pillClass: 'border-slate-400 bg-slate-100 text-slate-800',
  },
  submitted: {
    label: 'Submitted',
    dotClass: 'bg-white',
    pillClass: 'border-teal-600 bg-teal-600 text-white',
  },
}

export const MAX_ASSESSMENT_PDF_BYTES = 25 * 1024 * 1024

export const INITIAL_ASSESSMENTS = []
