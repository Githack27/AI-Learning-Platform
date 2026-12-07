import { randomInt } from 'node:crypto'

export const levels = ['Easy', 'Medium', 'Hard', 'Professional']
export const familyLabels = {
  above: 'Threshold Counting',
  divisible: 'Modular Filtering',
  firstCrossing: 'Prefix Search',
  streak: 'Consecutive Runs',
  gap: 'Pair Differences',
  window: 'Sliding Window',
  equalRemainder: 'Modular Hashing',
  target: 'Subarray Sums',
  distinct: 'Distinct Windows',
  inversions: 'Order Inversions',
  blocks: 'Disjoint Segments DP',
  ranked: 'Ranked Segment Sums',
  separated: 'Non-Adjacent DP',
}
const weeklyCounts = [3, 3, 2, 2]
export const weeklySize = weeklyCounts.reduce(
  (total, count) => total + count,
  0,
)
export const complexity = [
  'O(1)',
  'O(log n)',
  'O(n)',
  'O(n log n)',
  'O(n²)',
  'O(n³)',
  'exponential',
  'unknown',
]
export const transforms = {
  identity: ['Use the entries as given.', (a) => a],
  difference: [
    'First replace each entry after the first by its difference from the preceding original entry. Keep the first unchanged.',
    (a) => a.map((v, i) => (i ? v - a[i - 1] : v)),
  ],
  prefix: [
    'First replace each entry by the sum of the original entries up to and including it.',
    (a) => {
      let s = 0
      return a.map((v) => (s += v))
    },
  ],
  distance: [
    'First replace each entry by its absolute difference from the first original entry.',
    (a) => a.map((v) => Math.abs(v - a[0])),
  ],
  alternate: [
    'First negate the second, fourth and every other even-positioned entry (positions start at 1).',
    (a) => a.map((v, i) => (i % 2 ? -v : v)),
  ],
}

// Each family defines a language-neutral contract and an independent scoring oracle.
// Inputs and answers are materialized once when the weekly set is published.
function longest(a, predicate) {
  let best = 0,
    length = 0
  for (const value of a) {
    length = predicate(value) ? length + 1 : 0
    best = Math.max(best, length)
  }
  return best
}
function subarrayCount(a, k) {
  const counts = new Map([[0, 1]])
  let total = 0,
    sum = 0
  for (const x of a) {
    sum += x
    total += counts.get(sum - k) || 0
    counts.set(sum, (counts.get(sum) || 0) + 1)
  }
  return total
}
function distinctWindow(a, k) {
  const counts = new Map()
  let best = 0,
    left = 0
  for (let i = 0; i < a.length; i++) {
    counts.set(a[i], (counts.get(a[i]) || 0) + 1)
    while (counts.size > k) {
      const v = a[left++],
        count = counts.get(v) - 1
      if (count) counts.set(v, count)
      else counts.delete(v)
    }
    best = Math.max(best, i - left + 1)
  }
  return best
}
function bestBlocks(a, k) {
  // Small bounded judge inputs permit a simple exhaustive dynamic-programming oracle.
  let previous = Array(a.length + 1).fill(0)
  for (let count = 0; count < k; count++) {
    const next = [...previous]
    for (let end = 1; end <= a.length; end++) {
      let sum = 0
      for (let start = end; start > 0; start--) {
        sum += a[start - 1]
        next[end] = Math.max(
          next[end],
          next[end - 1],
          previous[start - 1] + sum,
        )
      }
    }
    previous = next
  }
  return previous[a.length]
}
const spec = (level, description, solve, time, space) => ({
  level,
  description,
  solve,
  time,
  space,
})
export const families = {
  above: spec(
    0,
    (k) => `Count the entries strictly greater than ${k}.`,
    (a, k) => a.filter((v) => v > k).length,
    'O(n)',
    'O(1)',
  ),
  deviation: spec(
    0,
    (k) =>
      `Print the sum of the absolute differences between each entry and ${k}.`,
    (a, k) => a.reduce((s, x) => s + Math.abs(x - k), 0),
    'O(n)',
    'O(1)',
  ),
  divisible: spec(
    0,
    (k) => `Count entries divisible by ${k}, including zero.`,
    (a, k) => a.filter((x) => x % k === 0).length,
    'O(n)',
    'O(1)',
  ),
  firstCrossing: spec(
    0,
    (k) =>
      `Print the first one-based position where the running sum reaches or exceeds ${k}. Print 0 if it never does.`,
    (a, k) => {
      let total = 0
      return a.findIndex((value) => (total += value) >= k) + 1
    },
    'O(n)',
    'O(1)',
  ),
  streak: spec(
    1,
    (k) =>
      `Find the length of the longest consecutive run of entries at least ${k}. Print 0 if there is none.`,
    (a, k) => longest(a, (x) => x >= k),
    'O(n)',
    'O(1)',
  ),
  gap: spec(
    1,
    (k) =>
      `Count unordered index pairs i < j whose values differ by exactly ${k} in absolute value.`,
    (a, k) =>
      a.reduce(
        (s, x, i) =>
          s + a.slice(0, i).filter((y) => Math.abs(y - x) === k).length,
        0,
      ),
    'O(n)',
    'O(n)',
  ),
  window: spec(
    1,
    (k) =>
      `Find the largest sum of a contiguous window of exactly ${k} entries. Print 0 if fewer than ${k} entries exist.`,
    (a, k) =>
      a.length < k
        ? 0
        : Math.max(
            ...a
              .slice(k - 1)
              .map((_, i) => a.slice(i, i + k).reduce((x, y) => x + y, 0)),
          ),
    'O(n)',
    'O(1)',
  ),
  equalRemainder: spec(
    1,
    (k) =>
      `Count index pairs i < j for which the difference between the two values is divisible by ${k}.`,
    (a, k) =>
      a.reduce(
        (pairs, value, i) =>
          pairs +
          a.slice(0, i).filter((other) => (value - other) % k === 0).length,
        0,
      ),
    'O(n)',
    'O(1)',
  ),
  target: spec(
    2,
    (k) => `Count the nonempty contiguous segments whose sum equals ${k}.`,
    subarrayCount,
    'O(n)',
    'O(n)',
  ),
  distinct: spec(
    2,
    (k) =>
      `Find the maximum length of a contiguous segment containing at most ${k} distinct values.`,
    distinctWindow,
    'O(n)',
    'O(n)',
  ),
  inversions: spec(
    2,
    (k) =>
      `Count index pairs i < j for which a[i] exceeds a[j] by at least ${k}.`,
    (a, k) =>
      a.reduce(
        (s, x, i) => s + a.slice(i + 1).filter((y) => x - y >= k).length,
        0,
      ),
    'O(n log n)',
    'O(n)',
  ),
  blocks: spec(
    3,
    (k) =>
      `Maximize the sum of entries selected from at most ${k} disjoint nonempty contiguous segments. Selecting none gives 0.`,
    bestBlocks,
    'O(n)',
    'O(1)',
  ),
  ranked: spec(
    3,
    (k) =>
      `List all nonempty contiguous-segment sums in descending order, retaining duplicates. Print the value in position ${k} (one-based), or 0 if there are fewer sums.`,
    (a, k) => {
      const sums = []
      for (let i = 0; i < a.length; i++) {
        let s = 0
        for (let j = i; j < a.length; j++) sums.push((s += a[j]))
      }
      return sums.sort((x, y) => y - x)[k - 1] ?? 0
    },
    'O(n)',
    'O(1)',
  ),
  separated: spec(
    3,
    (k) =>
      `Select any set of indices to maximize their sum of values. Any two selected indices must differ by at least ${k}. Print the maximum sum; the empty selection scores 0.`,
    (a, k) => {
      const best = [0]
      for (let i = 0; i < a.length; i++)
        best.push(Math.max(best[i], a[i] + best[Math.max(0, i + 1 - k)]))
      return best.at(-1)
    },
    'O(n)',
    'O(1)',
  ),
}

export function missingWeeklyFamilies(existing, recent) {
  const used = new Set(existing.map((row) => row.family))
  const history = recent.map((row) => row.family)
  const age = (family) =>
    history.includes(family) ? history.indexOf(family) : Infinity
  return weeklyCounts.flatMap((count, level) => {
    const needed = count - existing.filter((row) => row.level === level).length
    return Object.keys(families)
      .filter((family) => families[family].level === level && !used.has(family))
      .sort((a, b) => age(b) - age(a))
      .slice(0, Math.max(0, needed))
  })
}

export function makeProblem(design) {
  const family = families[design.family],
    k = design.parameter
  const [rule, transform] = transforms[design.transform || 'identity']
  const example = (a) => ({
    input: a.length + '\n' + a.join(' ') + '\n',
    output: String(family.solve(transform(a), k)),
  })
  const samples = [
    [k + 2, -1, k, 0, k + 1, 2],
    [1, -2, 3, 1, -1, 4, k],
  ]
  const randomArray = (n, lo, hi) =>
    Array.from({ length: n }, () => randomInt(lo, hi + 1))
  const arrays = [
    [k],
    [-51],
    [-100, 100, -100, 100],
    Array(12).fill(0),
    Array(19).fill(k),
    [k - 1, k, k + 1, k - 1],
    randomArray(37, -99, -1),
    randomArray(50, -4, 4),
    randomArray(97, -100, 100).sort((x, y) => x - y),
    randomArray(120, -100, 100).sort((x, y) => y - x),
    randomArray(256, -100, 100),
  ]
  return {
    publicProblem: {
      title: design.title,
      prompt: design.setting + '\n\n' + rule + ' ' + family.description(k),
      inputFormat:
        'Line 1 contains n. Line 2 contains n space-separated integers in their original order.',
      outputFormat: 'Print one integer followed by an optional newline.',
      constraints: '1 ≤ n ≤ 256; −100 ≤ a[i] ≤ 100.',
      samples: samples.map(example),
    },
    privateData: {
      tests: arrays.map(example),
      targetTime: family.time,
      targetSpace: family.space,
    },
  }
}
