import { afterEach, expect, test, vi } from 'vitest'
import { cleanup, render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import HomePage from '../components/pages/home/HomePage.jsx'
import TileCard from '../components/ui/TileCard.jsx'
import { api } from '../lib/api.js'

vi.mock('../lib/api.js', () => ({ api: vi.fn() }))

afterEach(() => {
  cleanup()
  vi.useRealTimers()
  vi.clearAllMocks()
})

test('keeps tools at top above separated bottom sections and shows backend-linked activity tracker', async () => {
  vi.useFakeTimers({ shouldAdvanceTime: true })
  vi.setSystemTime(new Date(2026, 11, 3, 10, 30))

  const activityFixture = {
    today: '2026-12-03',
    streakDays: 2,
    activeDaysThisWeek: 2,
    week: [
      {
        date: '2026-12-01',
        weekday: 'Tue',
        shortLabel: 'T',
        isToday: false,
        isFuture: false,
        active: false,
        count: 0,
        categories: { chat: 0, puzzle: 0 },
      },
      {
        date: '2026-12-02',
        weekday: 'Wed',
        shortLabel: 'W',
        isToday: false,
        isFuture: false,
        active: true,
        count: 1,
        categories: { chat: 0, puzzle: 1 },
      },
      {
        date: '2026-12-03',
        weekday: 'Thu',
        shortLabel: 'T',
        isToday: true,
        isFuture: false,
        active: true,
        count: 1,
        categories: { chat: 1, puzzle: 0 },
      },
    ],
  }

  api.mockImplementation(async (path) => {
    if (path === '/activity') return activityFixture
    if (path === '/puzzles/daily') return { progress: { status: 'SOLVED' } }
    if (path === '/tasks' || path === '/assessments' || path === '/notes')
      return { items: [] }
    return {}
  })

  const onNavigate = vi.fn()
  const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime })
  render(
    <HomePage
      user={{ id: 'u1', first_name: 'John', last_name: 'Doe' }}
      onNavigate={onNavigate}
    />,
  )

  const dateEl = screen.getByText('THURSDAY 3 DECEMBER')
  expect(dateEl.tagName).toBe('TIME')
  expect(dateEl.getAttribute('datetime')).toBe('2026-12-03')
  expect(
    screen.getByRole('heading', { name: 'Good morning John Doe' }),
  ).toBeTruthy()
  expect(screen.queryByText(/cadence/i)).toBeNull()

  const container = screen.getByRole('region', { name: 'Workspace tiles' })
  const grid = container.firstElementChild
  expect(grid.className).toContain('grid-cols-2')
  expect(grid.className).toContain('@md:grid-cols-4')
  expect(container.parentElement.className).not.toContain('@5xl:grid')

  const tileTitles = within(container)
    .getAllByRole('button')
    .map((btn) => btn.textContent)
  expect(tileTitles).toEqual([
    'Syllabus',
    'Tasks',
    'Exams',
    'Daily Puzzle',
    'Quiz',
    'Assessments',
    'Code Editor',
    'Coding progress',
    'Notes',
    'Meetings',
    'Announcements',
    'Profile',
  ])

  const tracker = screen.getByRole('region', {
    name: 'Daily activity tracker',
  })
  expect(await within(tracker).findByText('2d streak')).toBeTruthy()
  expect(within(tracker).getByText('Today')).toBeTruthy()

  await user.click(
    within(tracker).getByRole('button', { name: 'Wed 2026-12-02, active' }),
  )
  expect(within(tracker).getByText('Wed 2 Dec')).toBeTruthy()

  await user.click(
    within(tracker).getByRole('button', { name: 'Thu 2026-12-03, active' }),
  )
  expect(within(tracker).getByText('Chat')).toBeTruthy()
  expect(within(tracker).queryByText('Tasks')).toBeNull()
  expect(within(tracker).queryByText('Assessments')).toBeNull()
  expect(within(tracker).queryByText('Notes')).toBeNull()
  await user.click(within(tracker).getByRole('button', { name: 'Puzzle' }))
  expect(onNavigate).toHaveBeenCalledWith('daily-puzzle')

  const dock = screen.getByRole('region', {
    name: 'Pending work, unsaved notes, meetings, and assistant questions',
  })
  expect(dock.className).not.toContain('divide-y')
  expect(within(dock).getByText('Pending Tasks')).toBeTruthy()
  expect(within(dock).getByText('Pending Assessments')).toBeTruthy()
  expect(within(dock).getByText('Unsaved Notes')).toBeTruthy()
  expect(within(dock).getByText('Upcoming Meetings')).toBeTruthy()
  expect(
    within(dock).getByText('Agent Questions · Pending Reply'),
  ).toBeTruthy()
})

test('preserves loaded streak on failed refetch and leaves inactive days plain blank without a today dot', async () => {
  vi.useFakeTimers({ shouldAdvanceTime: true })
  vi.setSystemTime(new Date(2026, 11, 3, 10, 30))

  let failActivity = false
  api.mockImplementation(async (path) => {
    if (path === '/activity') {
      if (failActivity) throw new Error('Network error')
      return {
        today: '2026-12-03',
        streakDays: 4,
        activeDaysThisWeek: 4,
        week: [
          {
            date: '2026-12-03',
            weekday: 'Thu',
            shortLabel: 'T',
            isToday: true,
            isFuture: false,
            active: false,
            count: 0,
            categories: { chat: 0, puzzle: 0 },
          },
        ],
      }
    }
    return { items: [] }
  })

  render(<HomePage user={{ id: 'u2', first_name: 'Sam', last_name: 'K' }} />)
  const tracker = screen.getByRole('region', {
    name: 'Daily activity tracker',
  })

  expect(await within(tracker).findByText('4d streak')).toBeTruthy()
  const thuBtn = within(tracker).getByRole('button', { name: 'Thu 2026-12-03' })
  expect(thuBtn.querySelector('.bg-brand')).toBeNull()
  expect(thuBtn.firstElementChild.className).toContain('bg-slate-50')

  failActivity = true
  window.dispatchEvent(new Event('focus'))
  await Promise.resolve()
  expect(within(tracker).getByText('4d streak')).toBeTruthy()
  expect(within(tracker).queryByText('0/7 days')).toBeNull()
})

test('TileCard renders title, icon, and invokes click handler', async () => {
  const user = userEvent.setup()
  const onClick = vi.fn()
  render(
    <TileCard
      title="Syllabus"
      icon={<span data-testid="tile-icon" />}
      onClick={onClick}
    />,
  )

  expect(screen.getByTestId('tile-icon')).toBeTruthy()
  await user.click(screen.getByRole('button', { name: 'Syllabus' }))
  expect(onClick).toHaveBeenCalledTimes(1)
})

test('highlights active pending tasks cleanly without truncating card headers in mid-size 3-col grid', async () => {
  vi.useFakeTimers({ shouldAdvanceTime: true })
  vi.setSystemTime(new Date(2026, 11, 3, 10, 30))

  api.mockImplementation(async (path) => {
    if (path === '/tasks') {
      return {
        items: [],
        pendingItems: [{ id: 'ct-1', title: 'Test', source: 'teacher', subject: 'Mathematics', status: 'ready' }],
        stats: { pending: 1 },
      }
    }
    if (path === '/activity') {
      return {
        today: '2026-12-03',
        streakDays: 1,
        activeDaysThisWeek: 1,
        week: [],
      }
    }
    return { items: [] }
  })

  const onNavigate = vi.fn()
  const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime })
  render(
    <HomePage
      user={{ id: 'u3', first_name: 'Aria', last_name: 'R' }}
      onNavigate={onNavigate}
    />,
  )

  const dock = screen.getByRole('region', {
    name: 'Pending work, unsaved notes, meetings, and assistant questions',
  })
  expect(await within(dock).findByText('1 pending')).toBeTruthy()
  expect(within(dock).getByText('Test')).toBeTruthy()
  expect(within(dock).getByText('Mathematics')).toBeTruthy()

  const topGrid = dock.firstElementChild
  expect(topGrid.className).toContain('@lg:grid-cols-3')
  expect(topGrid.className).toContain('grid-cols-1')
  expect(within(dock).getByRole('heading', { name: 'Pending Tasks' }).className).not.toContain('truncate')
  expect(within(dock).getByRole('heading', { name: 'Pending Assessments' }).className).not.toContain('truncate')

  await user.click(within(dock).getByRole('button', { name: /Test/ }))
  expect(onNavigate).toHaveBeenCalledWith('tasks')
})
