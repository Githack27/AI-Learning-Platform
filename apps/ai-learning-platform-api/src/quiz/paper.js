import { readFileSync } from 'node:fs'
import { randomInt, randomUUID } from 'node:crypto'
const bank = JSON.parse(
  readFileSync(new URL('./bank.json', import.meta.url), 'utf8'),
)
export function shuffle(items) {
  const copy = [...items]
  for (let i = copy.length - 1; i > 0; i--) {
    const j = randomInt(i + 1)
    ;[copy[i], copy[j]] = [copy[j], copy[i]]
  }
  return copy
}
export function buildPaper(grade, subjects) {
  let candidates = bank.filter(
    (q) => q.grade === grade && subjects.includes(q.subject),
  )
  if (grade <= 10) {
    candidates = []
    for (let i = 0; i < 24; i++) {
      const a = randomInt(2, grade < 3 ? 20 : 80),
        b = randomInt(2, grade < 3 ? 10 : 30)
      const multiply = grade >= 3 && i % 2 === 0
      const answer = multiply ? a * b : a + b
      let prompt,
        correct,
        chapter = 'Numbers',
        distractors
      if (grade === 10) {
        chapter = 'Quadratic equations'
        prompt = `What are the real solutions of x^2 - ${a * a} = 0?`
        correct = `${a} and -${a}`
        distractors = [`${a} only`, `-${a} only`, '0 only']
      } else if (grade === 9) {
        chapter = 'Polynomials'
        prompt = `Expand (x + ${a})(x + ${b}).`
        correct = `x^2 + ${a + b}x + ${a * b}`
        distractors = [
          `x^2 + ${a + b + 1}x + ${a * b}`,
          `x^2 + ${a + b}x + ${a * b + 1}`,
          `x^2 + ${a + b - 1}x + ${a * b}`,
        ]
      } else if (grade === 8) {
        chapter = 'Linear equations'
        prompt = `Solve ${b}x + ${a} = ${b * (i + 2) + a}. What is x?`
        correct = String(i + 2)
      } else if (grade === 7) {
        chapter = 'Comparing quantities'
        prompt = `What is ${b}% of ${a * 100}?`
        correct = String(a * b)
      } else if (grade === 6) {
        chapter = 'Mensuration'
        prompt = `A rectangle has length ${a} cm and width ${b} cm. What is its perimeter in cm?`
        correct = String(2 * (a + b))
      } else {
        chapter = multiply ? 'Multiplication' : 'Numbers'
        prompt = `What is ${a} ${multiply ? 'x' : '+'} ${b}?`
        correct = String(answer)
      }
      candidates.push({
        subject: 'MATHEMATICS',
        chapter,
        prompt,
        answer: correct,
        distractors:
          distractors ||
          [1, -1, 3].map((delta) => String(Number(correct) + delta)),
      })
    }
    candidates.push(
      ...bank
        .filter((q) => q.subject === 'ENGLISH' && q.grade === 11)
        .slice(0, 1)
        .map((q) => ({ ...q, grade })),
    )
    if (grade <= 5) {
      candidates = candidates.filter((q) => q.subject !== 'ENGLISH')
      candidates.push({
        subject: 'ENGLISH',
        grade,
        chapter: 'Words',
        prompt:
          grade <= 2
            ? 'Which letter comes after A?'
            : 'What is the plural of child?',
        answer: grade <= 2 ? 'B' : 'children',
        distractors:
          grade <= 2 ? ['C', 'D', 'E'] : ['childs', 'childes', 'childrens'],
      })
    }
    for (const [prompt, answer, distractors] of [
      [
        'Which organ pumps blood around the body?',
        'Heart',
        ['Lung', 'Kidney', 'Stomach'],
      ],
      [
        grade <= 3
          ? 'What do most green plants need to make their food?'
          : 'Which process allows green plants to make food using sunlight?',
        grade <= 3 ? 'Sunlight' : 'Photosynthesis',
        grade <= 3
          ? ['Plastic', 'Sand alone', 'Darkness alone']
          : ['Evaporation', 'Condensation', 'Freezing'],
      ],
      ['Which planet is our home?', 'Earth', ['Mars', 'Venus', 'Jupiter']],
      [
        'In which direction does the Sun appear to rise?',
        'East',
        ['West', 'North', 'South'],
      ],
    ])
      candidates.push({
        subject: 'SCIENCE',
        grade,
        chapter: 'Living things and our environment',
        prompt,
        answer,
        distractors,
      })
  }
  if (grade >= 6 && grade <= 10) {
    candidates = candidates.filter((q) => q.subject !== 'SCIENCE')
    const science = {
      6: [
        [
          'Materials',
          'Which change is reversible?',
          'Melting ice',
          'Burning paper',
          'Cooking an egg',
          'Rusting iron',
        ],
        [
          'Living things',
          'Which structure absorbs water from soil in most plants?',
          'Roots',
          'Flowers',
          'Fruits',
          'Seeds only',
        ],
        [
          'Light',
          'Which material is transparent?',
          'Clear glass',
          'Wood',
          'Stone',
          'Cardboard',
        ],
        [
          'Electricity',
          'A complete conducting path is a/an:',
          'Closed circuit',
          'Open circuit',
          'Insulator',
          'Broken wire',
        ],
      ],
      7: [
        [
          'Heat',
          'The transfer of heat through direct contact is:',
          'Conduction',
          'Condensation',
          'Evaporation',
          'Freezing',
        ],
        [
          'Nutrition',
          'Green plants are normally:',
          'Autotrophs',
          'Parasites only',
          'Saprotrophs only',
          'Non-living',
        ],
        [
          'Acids and bases',
          'A substance that turns blue litmus red is usually:',
          'Acidic',
          'Basic',
          'Neutral',
          'A metal only',
        ],
        [
          'Physical changes',
          'Which is a physical change?',
          'Melting ice',
          'Burning wood',
          'Rusting iron',
          'Souring milk',
        ],
      ],
      8: [
        [
          'Force',
          'The SI unit of force is:',
          'Newton',
          'Metre',
          'Second',
          'Kelvin',
        ],
        [
          'Friction',
          'Friction generally acts:',
          'Against relative motion',
          'Only upward',
          'Only downward',
          'Only in a vacuum',
        ],
        [
          'Cells',
          'The basic structural unit of life is the:',
          'Cell',
          'Tissue only',
          'Organ only',
          'System only',
        ],
        [
          'Sound',
          'Sound is produced by:',
          'Vibrations',
          'Stillness only',
          'Darkness',
          'A vacuum alone',
        ],
      ],
      9: [
        [
          'Motion',
          'The slope of a velocity-time graph represents:',
          'Acceleration',
          'Distance',
          'Mass',
          'Density',
        ],
        [
          'Atoms',
          'The atomic number equals the number of:',
          'Protons',
          'Neutrons always',
          'Protons plus neutrons',
          'Electron shells',
        ],
        [
          'Cells',
          'The cell membrane is:',
          'Selectively permeable',
          'Always completely rigid',
          'Only present in plants',
          'Made of cellulose only',
        ],
        [
          'Gravitation',
          'An object in free fall near Earth accelerates mainly because of:',
          'Gravity',
          'Magnetism only',
          'Friction only',
          'Its colour',
        ],
      ],
      10: [
        [
          'Electricity',
          'A current of 2 A through a resistance of 3 ohm requires a potential difference of:',
          '6 V',
          '1.5 V',
          '5 V',
          '9 V',
        ],
        [
          'Chemical reactions',
          'A balanced chemical equation obeys conservation of:',
          'Mass',
          'Colour',
          'Temperature',
          'Volume in every reaction',
        ],
        [
          'Life processes',
          'Photosynthesis releases:',
          'Oxygen',
          'Nitrogen only',
          'Methane',
          'Helium',
        ],
        [
          'Acids and bases',
          'A solution with pH 2 is:',
          'Acidic',
          'Neutral',
          'Basic',
          'Always pure water',
        ],
      ],
    }
    candidates.push(
      ...science[grade].map(([chapter, prompt, answer, ...distractors]) => ({
        grade,
        subject: 'SCIENCE',
        chapter,
        prompt,
        answer,
        distractors,
      })),
    )
  }
  const buckets = shuffle([...new Set(candidates.map((q) => q.subject))]).map(
    (subject) => shuffle(candidates.filter((q) => q.subject === subject)),
  )
  const selected = [],
    usedPrompts = new Set()
  while (selected.length < 12 && buckets.some((b) => b.length))
    for (const bucket of buckets) {
      if (bucket.length && selected.length < 12) {
        const question = bucket.pop()
        if (!usedPrompts.has(question.prompt)) {
          usedPrompts.add(question.prompt)
          selected.push(question)
        }
      }
    }
  if (selected.length < 12)
    throw Object.assign(
      Error('A quiz for this subject group is not ready yet.'),
      { statusCode: 503 },
    )
  return selected.map((q) => {
    const correctId = randomUUID()
    return {
      id: randomUUID(),
      subject: q.subject.replaceAll('_', ' '),
      chapter: q.chapter,
      prompt: q.prompt,
      options: shuffle([
        { id: correctId, label: q.answer },
        ...q.distractors.map((label) => ({ id: randomUUID(), label })),
      ]),
      correctOption: correctId,
    }
  })
}
export const publicPaper = (paper) =>
  shuffle(paper).map(({ correctOption: _key, ...q }) => ({
    ...q,
    options: shuffle(q.options),
  }))
export function gradePaper(paper, answers) {
  const correct = paper.filter((q) => answers[q.id] === q.correctOption).length
  return { correct, points: correct * 10 }
}
