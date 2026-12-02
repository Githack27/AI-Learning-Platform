import { afterEach, expect, test, vi } from 'vitest'
import { cleanup, render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import HomePage from '../components/pages/home/HomePage.jsx'
import TileCard from '../components/ui/TileCard.jsx'

afterEach(() => {
  cleanup()
  vi.useRealTimers()
})

test('displays formatted uppercase date, Good morning greeting, and all navbar tile cards inside container', () => {
  vi.useFakeTimers()
  vi.setSystemTime(new Date(2026, 10, 29, 10, 30))

  render(<HomePage user={{ first_name: 'John', last_name: 'Doe' }} />)

  const dateEl = screen.getByText('SUNDAY 29 NOVEMBER')
  expect(dateEl.tagName).toBe('TIME')
  expect(dateEl.getAttribute('datetime')).toBe('2026-11-29')
  expect(
    screen.getByRole('heading', { name: 'Good morning John Doe' }),
  ).toBeTruthy()

  const container = screen.getByRole('region', { name: 'Workspace tiles' })
  const grid = container.firstElementChild
  expect(grid.className).toContain('grid-cols-2')
  expect(grid.className).toContain('@md:grid-cols-4')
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
    'Profile',
  ])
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
