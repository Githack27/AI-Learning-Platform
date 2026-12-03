import test from 'node:test'
import assert from 'node:assert/strict'
import { releaseWindow } from '../src/challenges/generation.js'
import {
  families,
  missingWeeklyFamilies,
  makeProblem,
} from '../src/challenges/catalog.js'
import { mark, hintSchema } from '../src/challenges/contracts.js'

test('weekly releases anchor at first publication and skip missed weeks', () => {
  const first = releaseWindow(
    '2026-12-01',
    false,
    new Date('2026-12-03T10:00Z'),
  )
  assert.equal(first.end, '2026-12-10T10:00:00.000Z')
  const later = releaseWindow(first.end, true, new Date('2026-12-26T12:00Z'))
  assert.deepEqual(later, {
    start: '2026-12-24T10:00:00.000Z',
    end: '2026-12-31T10:00:00.000Z',
  })
})
test('fresh weeks contain ten distinct challenges and existing weeks receive only their missing families', () => {
  const existing = ['above', 'gap', 'target', 'ranked'].map((family) => ({
    family,
    level: families[family].level,
  }))
  const fresh = missingWeeklyFamilies([], existing)
  assert.equal(new Set(fresh).size, 10)
  assert.ok(!fresh.includes('above'))
  const extra = missingWeeklyFamilies(existing, existing)
  assert.equal(extra.length, 6)
  const full = [
    ...existing,
    ...extra.map((family) => ({ family, level: families[family].level })),
  ]
  assert.equal(new Set(full.map((row) => row.family)).size, 10)
  assert.deepEqual(
    [0, 1, 2, 3].map(
      (level) => full.filter((row) => row.level === level).length,
    ),
    [3, 3, 2, 2],
  )
  assert.deepEqual(missingWeeklyFamilies(full, full), [])
})
test('every tier has independent public samples and private boundary cases', () => {
  for (const family of Object.keys(families)) {
    const { publicProblem, privateData } = makeProblem({
      family,
      title: 'Observe the sequence',
      setting: 'Read this sequence.',
      parameter: 3,
    })
    assert.equal(publicProblem.samples.length, 2)
    assert.equal(publicProblem.tests, undefined)
    const inputs = new Set(publicProblem.samples.map((c) => c.input))
    for (const c of privateData.tests) {
      assert.match(c.output, /^-?\d+$/)
      assert.ok(!inputs.has(c.input))
      inputs.add(c.input)
    }
    assert.ok(privateData.tests.some((c) => c.input.startsWith('256\n')))
    if (family === 'above') assert.equal(publicProblem.samples[0].output, '2')
  }
})
test('complexity marks reward correct general solutions, and hints accept only safe focus keys', () => {
  const targets = { targetTime: 'O(n)', targetSpace: 'O(1)' }
  const optimal = { time: 'O(n)', space: 'O(1)', generalSolution: true }
  assert.deepEqual(mark(10, 10, optimal, targets), {
    solved: true,
    score: 100,
    timePoints: 15,
    spacePoints: 15,
  })
  assert.equal(mark(5, 10, optimal, targets).solved, false)
  assert.equal(
    mark(10, 10, { ...optimal, generalSolution: false }, targets).timePoints,
    0,
  )
  assert.ok(hintSchema.safeParse({ focus: 'trace' }).success)
  assert.ok(
    !hintSchema.safeParse({ focus: 'trace', solution: 'answer' }).success,
  )
})
