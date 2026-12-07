export const HOME_PAGE = {
  id: 'home',
  label: 'Home',
}

export const TILE_NAV_ITEMS = [
  {
    id: 'syllabus',
    label: 'Syllabus',
    icon: 'syllabus',
    iconBg: 'bg-[#232f7d]',
  },
  {
    id: 'tasks',
    label: 'Tasks',
    icon: 'tasks',
    iconBg: 'bg-emerald-600',
  },
  {
    id: 'exams',
    label: 'Exams',
    icon: 'exams',
    iconBg: 'bg-violet-600',
  },
  {
    id: 'daily-puzzle',
    label: 'Daily Puzzle',
    icon: 'puzzle',
    iconBg: 'bg-orange-500',
  },
  {
    id: 'quiz',
    label: 'Quiz',
    icon: 'quiz',
    iconBg: 'bg-blue-600',
  },
  {
    id: 'assessments',
    label: 'Assessments',
    icon: 'assessments',
    iconBg: 'bg-teal-600',
  },
  {
    id: 'code-editor',
    label: 'Code Editor',
    icon: 'code',
    iconBg: 'bg-slate-800',
  },
  {
    id: 'coding-progress',
    label: 'Coding progress',
    icon: 'assessments',
    iconBg: 'bg-indigo-700',
  },
  {
    id: 'notes',
    label: 'Notes',
    icon: 'notes',
    iconBg: 'bg-amber-600',
  },
  {
    id: 'meetings',
    label: 'Meetings',
    icon: 'meetings',
    iconBg: 'bg-cyan-600',
  },
  {
    id: 'announcements',
    label: 'Announcements',
    icon: 'announcements',
    iconBg: 'bg-purple-600',
  },
  {
    id: 'profile',
    label: 'Profile',
    icon: 'profile',
    iconBg: 'bg-rose-600',
  },
]

const timeTable = {
  id: 'time-table',
  label: 'Time Table',
  icon: 'time-table',
  iconBg: 'bg-sky-700',
}

export const TEACHER_TILE_NAV_ITEMS = [
  ...TILE_NAV_ITEMS.filter(({ id }) =>
    [
      'syllabus',
      'tasks',
      'exams',
      'assessments',
      'notes',
      'meetings',
      'announcements',
    ].includes(id),
  ).map((item) => (item.id === 'exams' ? { ...item, label: 'Exam' } : item)),
  timeTable,
  TILE_NAV_ITEMS.find(({ id }) => id === 'profile'),
]

const pagesFromTiles = (tiles) => [
  HOME_PAGE,
  ...tiles.map(({ id, label }) => ({ id, label })),
]

export const WORKSPACE_PAGES = pagesFromTiles(TILE_NAV_ITEMS)
export const TEACHER_WORKSPACE_PAGES = pagesFromTiles(TEACHER_TILE_NAV_ITEMS)
