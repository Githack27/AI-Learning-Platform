import { afterEach, expect, test, vi } from 'vitest'
import { cleanup, render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import CodingProgress from '../components/pages/code/CodingProgress.jsx'
import { api } from '../lib/api.js'

vi.mock('../lib/api.js', () => ({ api: vi.fn() }))

afterEach(() => {
  cleanup()
  vi.clearAllMocks()
})

const richOverview = {
  weekStartsAt: '2026-12-03T10:00:00Z',
  nextRelease: '2026-12-10T10:00:00Z',
  metrics: {
    attempted: 1,
    solved: 1,
    firstTrySolves: 1,
    runs: 2,
    submissions: 1,
    avgBestScore: 100,
    correctnessEfficiency: 100,
    timeEfficiency: 100,
    spaceEfficiency: 100,
    weeklyTotal: 2,
    weeklySolved: 1,
    weeklyAttempted: 1,
    avgRuntimeMs: 42,
    avgPeakKiB: 10240,
  },
  items: [
    {
      id: 'c1',
      title: 'Observatory Clarity Log',
      difficulty: 'Easy',
      family: 'above',
      topic: 'Threshold Counting',
      targetTime: 'O(n)',
      targetSpace: 'O(1)',
      solved: true,
      status: 'Solved',
      runs: 2,
      submissions: 1,
      bestScore: 100,
      bestCorrectnessPoints: 70,
      bestTimePoints: 15,
      bestSpacePoints: 15,
      lastAttemptId: 'a1',
      lastTelemetry: {
        id: 'a1',
        mode: 'submit',
        language: 'python',
        time: 'O(n)',
        space: 'O(1)',
        runtimeMs: 42,
        peakKiB: 10240,
        score: 100,
        solved: true,
        timePoints: 15,
        spacePoints: 15,
        createdAt: '2026-12-04T12:00:00Z',
      },
    },
    {
      id: 'c2',
      title: 'Track Lap Splits',
      difficulty: 'Medium',
      family: 'window',
      topic: 'Sliding Window',
      targetTime: 'O(n)',
      targetSpace: 'O(1)',
      solved: false,
      status: '',
      runs: 0,
      submissions: 0,
      bestScore: null,
      bestCorrectnessPoints: null,
      bestTimePoints: null,
      bestSpacePoints: null,
      lastAttemptId: null,
      lastTelemetry: null,
    },
  ],
  breakdowns: {
    byDifficulty: [
      {
        level: 0,
        difficulty: 'Easy',
        total: 1,
        weeklyTotal: 1,
        attempted: 1,
        solved: 1,
        weeklyAttempted: 1,
        weeklySolved: 1,
        avgScore: 100,
      },
      {
        level: 1,
        difficulty: 'Medium',
        total: 1,
        weeklyTotal: 1,
        attempted: 0,
        solved: 0,
        weeklyAttempted: 0,
        weeklySolved: 0,
        avgScore: null,
      },
      {
        level: 2,
        difficulty: 'Hard',
        total: 0,
        weeklyTotal: 0,
        attempted: 0,
        solved: 0,
        weeklyAttempted: 0,
        weeklySolved: 0,
        avgScore: null,
      },
      {
        level: 3,
        difficulty: 'Professional',
        total: 0,
        weeklyTotal: 0,
        attempted: 0,
        solved: 0,
        weeklyAttempted: 0,
        weeklySolved: 0,
        avgScore: null,
      },
    ],
    byTopic: [
      {
        family: 'above',
        label: 'Threshold Counting',
        targetTime: 'O(n)',
        targetSpace: 'O(1)',
        total: 1,
        attempted: 1,
        solved: 1,
        bestScore: 100,
      },
    ],
    byLanguage: [
      {
        language: 'python',
        attempts: 3,
        runs: 2,
        submissions: 1,
        solvedChallenges: 1,
        avgRuntimeMs: 38,
        avgPeakKiB: 10240,
      },
    ],
  },
  recentAttempts: [
    {
      id: 'a1',
      challengeId: 'c1',
      title: 'Observatory Clarity Log',
      difficulty: 'Easy',
      topic: 'Threshold Counting',
      mode: 'submit',
      language: 'python',
      state: 'done',
      score: 100,
      solved: true,
      time: 'O(n)',
      space: 'O(1)',
      runtimeMs: 42,
      peakKiB: 10240,
      isCurrentWeek: true,
      createdAt: '2026-12-04T12:00:00Z',
    },
  ],
  pending: null,
}

test('renders skill rubric cockpit, language & pattern telemetry, execution stream, and filterable challenge cards', async () => {
  api.mockImplementation(async (path) => {
    if (path === '/coding') return richOverview
    if (path === '/coding/history') {
      return {
        items: [
          {
            id: 'h1',
            title: 'Library Archive Sum',
            difficulty: 'Easy',
            topic: 'Modular Filtering',
            solved: true,
            runs: 1,
            submissions: 1,
            bestScore: 95,
            lastTelemetry: {
              language: 'python',
              time: 'O(n)',
              space: 'O(1)',
              runtimeMs: 28,
              peakKiB: 5120,
            },
          },
        ],
        next: null,
      }
    }
    return {}
  })

  const onOpen = vi.fn()
  const user = userEvent.setup()
  render(<CodingProgress onOpen={onOpen} />)

  expect(await screen.findByText('50%')).toBeTruthy()
  const hero = screen.getByRole('banner')
  const analytics = screen.getByRole('region', {
    name: 'Coding skill analytics',
  })
  expect(within(hero).getByText('Avg 100/100')).toBeTruthy()
  expect(within(hero).getByText('42 ms')).toBeTruthy()
  expect(within(hero).getByText('10.0 MiB')).toBeTruthy()

  // Pattern & language telemetry switcher
  expect(within(analytics).getByText('Threshold Counting')).toBeTruthy()
  await user.click(within(analytics).getByRole('tab', { name: 'Languages' }))
  expect(within(analytics).getAllByText('Python').length).toBeGreaterThan(0)
  expect(within(analytics).getByText('2 runs · 1 submits')).toBeTruthy()

  // Difficulty mastery filters challenge grid
  const workbench = screen.getByRole('region', {
    name: 'Weekly challenges workbench',
  })
  expect(within(workbench).getByText('Observatory Clarity Log')).toBeTruthy()
  expect(within(workbench).getByText('Track Lap Splits')).toBeTruthy()

  await user.click(within(analytics).getByRole('button', { name: /Medium/ }))
  expect(within(workbench).queryByText('Observatory Clarity Log')).toBeNull()
  expect(within(workbench).getByText('Track Lap Splits')).toBeTruthy()

  await user.click(within(workbench).getByRole('button', { name: /Track Lap Splits/ }))
  expect(onOpen).toHaveBeenCalledWith('c2')

  // Past weeks archive loads telemetry
  await user.click(screen.getByRole('button', { name: 'View past attempts' }))
  expect(await screen.findByText('Library Archive Sum')).toBeTruthy()
})

test('does not invent placeholder scores or telemetry before any submission exists', async () => {
  api.mockResolvedValue({
    nextRelease: null,
    items: [],
    metrics: {
      attempted: 0,
      solved: 0,
      firstTrySolves: 0,
      runs: 0,
      submissions: 0,
      avgBestScore: null,
      correctnessEfficiency: null,
      timeEfficiency: null,
      spaceEfficiency: null,
      weeklyTotal: 0,
      weeklySolved: 0,
      avgRuntimeMs: null,
      avgPeakKiB: null,
    },
    breakdowns: { byDifficulty: [], byTopic: [], byLanguage: [] },
    recentAttempts: [],
    pending: null,
  })

  render(<CodingProgress onOpen={vi.fn()} />)
  expect(await screen.findByText('Avg —')).toBeTruthy()
  expect(
    screen.getByText(
      'Your weekly set is being prepared. It will appear here automatically.',
    ),
  ).toBeTruthy()
})
