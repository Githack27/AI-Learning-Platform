import { createHash } from 'node:crypto'

const hash = (value) => createHash('sha256').update(value).digest('hex')
const choice = (
  id,
  category,
  title,
  question,
  labels,
  correct,
  hints,
  explanation,
) => ({
  id,
  category,
  title,
  difficulty: 'Easy',
  kind: 'choice',
  question,
  options: labels.map((label) => ({
    value: hash(id + ':' + label).slice(0, 12),
    label,
  })),
  answers: [hash(id + ':' + labels[correct]).slice(0, 12)],
  answerLabel: labels[correct],
  hints,
  explanation,
})
const short = (
  id,
  category,
  title,
  question,
  answers,
  hints,
  explanation,
  difficulty = 'Medium',
) => ({
  id,
  category,
  title,
  difficulty,
  kind: 'text',
  question,
  options: [],
  answers: answers.map(String),
  answerLabel: String(answers[0]),
  hints,
  explanation,
})
const bank = [
  choice(
    'planet-v1',
    'Science',
    'A giant in space',
    'Which is the largest planet in our solar system?',
    ['Earth', 'Saturn', 'Jupiter', 'Neptune'],
    2,
    ['It is a gas giant.', 'It is famous for the Great Red Spot.'],
    'Jupiter is the largest planet in our solar system. Its Great Red Spot is a huge, long-lasting storm.',
  ),
  choice(
    'leaf-v1',
    'Science',
    'The colour of a leaf',
    'Which pigment helps plants absorb light for photosynthesis?',
    ['Haemoglobin', 'Chlorophyll', 'Melanin', 'Keratin'],
    1,
    [
      'Think about the green colour of most leaves.',
      'The word begins with “chloro”.',
    ],
    'Chlorophyll absorbs light energy used in photosynthesis. It gives many leaves their green colour.',
  ),
  choice(
    'anthem-v1',
    'General knowledge',
    'A musical connection',
    'Who wrote Jana Gana Mana, India’s national anthem?',
    [
      'Sarojini Naidu',
      'Bankim Chandra Chattopadhyay',
      'Rabindranath Tagore',
      'Subramania Bharati',
    ],
    2,
    [
      'The writer was also a poet from Bengal.',
      'He won the Nobel Prize in Literature in 1913.',
    ],
    'Rabindranath Tagore wrote Jana Gana Mana. Bankim Chandra Chattopadhyay wrote Vande Mataram, India’s national song.',
  ),
  choice(
    'ocean-v1',
    'Geography',
    'An ocean-sized question',
    'Which is the largest ocean on Earth?',
    ['Atlantic Ocean', 'Indian Ocean', 'Arctic Ocean', 'Pacific Ocean'],
    3,
    [
      'It lies between Asia and the Americas.',
      'Its name is associated with being peaceful.',
    ],
    'The Pacific Ocean is the largest ocean. It stretches between Asia and Australia on one side and the Americas on the other.',
  ),
  choice(
    'gas-v1',
    'Science',
    'A plant’s ingredient',
    'Which gas do green plants take in for photosynthesis?',
    ['Oxygen', 'Carbon dioxide', 'Helium', 'Hydrogen'],
    1,
    ['It contains carbon.', 'Its chemical formula is CO₂.'],
    'Plants use carbon dioxide and water, with light energy, to make sugars during photosynthesis. Oxygen is released.',
  ),
  choice(
    'shape-v1',
    'Logic',
    'The odd one out',
    'Which shape is different because it is three-dimensional?',
    ['Circle', 'Triangle', 'Cube', 'Square'],
    2,
    ['Look for a shape with volume.', 'It has six square faces.'],
    'A cube is three-dimensional: it has length, width and height. A circle, triangle and square are two-dimensional shapes.',
  ),
  choice(
    'race-v1',
    'Logic',
    'Mind your position',
    'You overtake the runner in second place. What position are you in now?',
    ['First', 'Second', 'Third', 'Last'],
    1,
    [
      'You take the position of the runner you pass.',
      'You have not passed the runner in first place.',
    ],
    'You are now second. Passing the second-place runner puts you in their position, not in first place.',
  ),
  choice(
    'month-v1',
    'Logic',
    'A calendar twist',
    'How many months in a regular year have at least 28 days?',
    ['One', 'Two', 'Eleven', 'Twelve'],
    3,
    [
      'Read “at least” carefully.',
      'A month with 30 days also contains a 28th day.',
    ],
    'All twelve months have at least 28 days. February is not the only month that contains a 28th day.',
  ),
  choice(
    'family-v1',
    'Logic',
    'A small family',
    'Two fathers and two sons share three apples. Each person gets one apple. How is this possible?',
    [
      'One person gets no apple',
      'There are a grandfather, a father and a son',
      'One apple is cut in half',
      'There are four people',
    ],
    1,
    ['A person can be both a father and a son.', 'Think of three generations.'],
    'There are three people: a grandfather, his son, and his grandson. The middle person is both a father and a son.',
  ),
  choice(
    'sunlight-v1',
    'Science',
    'Travelling light',
    'In a vacuum, which travels fastest?',
    ['Sound', 'Light', 'A passenger plane', 'A falling stone'],
    1,
    [
      'Sound needs a material medium to travel.',
      'This is how sunlight reaches Earth through space.',
    ],
    'Light travels through a vacuum at about 300,000 kilometres per second. Sound cannot travel through a vacuum.',
  ),
  choice(
    'instrument-v1',
    'General knowledge',
    'Taking the temperature',
    'Which instrument measures temperature?',
    ['Barometer', 'Thermometer', 'Speedometer', 'Compass'],
    1,
    [
      'Its name contains a word root related to heat.',
      'A doctor might use one to check for a fever.',
    ],
    'A thermometer measures temperature. A barometer measures air pressure, a speedometer measures speed, and a compass indicates direction.',
  ),
  choice(
    'earth-v1',
    'Geography',
    'An imaginary line',
    'Which imaginary line divides Earth into the Northern and Southern Hemispheres?',
    [
      'Prime Meridian',
      'Tropic of Cancer',
      'Equator',
      'International Date Line',
    ],
    2,
    [
      'Its latitude is zero degrees.',
      'It runs around Earth halfway between the poles.',
    ],
    'The Equator is at 0° latitude and divides Earth into the Northern and Southern Hemispheres.',
  ),
  choice(
    'chess-v1',
    'General knowledge',
    'One move at a time',
    'Which chess piece moves in an L-shape?',
    ['Bishop', 'Rook', 'Knight', 'King'],
    2,
    [
      'It can jump over other pieces.',
      'It is usually shaped like a horse’s head.',
    ],
    'A knight moves two squares in one direction and one square perpendicular to it, forming an L-shape. It can jump over pieces.',
  ),
  choice(
    'renewable-v1',
    'Science',
    'Energy for tomorrow',
    'Which of these is a renewable energy source?',
    ['Coal', 'Petroleum', 'Natural gas', 'Sunlight'],
    3,
    [
      'Fossil fuels take extremely long periods to form.',
      'Solar panels use this source.',
    ],
    'Sunlight is a renewable energy source. Coal, petroleum and natural gas are fossil fuels that are not replenished on human timescales.',
  ),
  choice(
    'water-v1',
    'Science',
    'A familiar formula',
    'What is the chemical formula of water?',
    ['CO₂', 'H₂O', 'O₂', 'NaCl'],
    1,
    [
      'Each molecule contains hydrogen and oxygen.',
      'There are two hydrogen atoms for each oxygen atom.',
    ],
    'Water is H₂O: each molecule has two hydrogen atoms and one oxygen atom. NaCl is sodium chloride, the main substance in table salt.',
  ),
  choice(
    'capital-v1',
    'General knowledge',
    'Know your country',
    'What is the capital of India?',
    ['Mumbai', 'Kolkata', 'New Delhi', 'Chennai'],
    2,
    [
      'It is in the northern part of India.',
      'The Parliament of India is located there.',
    ],
    'New Delhi is the capital of India. Mumbai, Kolkata and Chennai are other major Indian cities.',
  ),
  choice(
    'binary-v1',
    'Technology',
    'Two symbols, many possibilities',
    'Which two digits are used in the binary number system?',
    ['1 and 2', '0 and 1', '0 and 9', '2 and 8'],
    1,
    [
      'Binary is a base-two number system.',
      'One of its digits represents zero.',
    ],
    'Binary uses 0 and 1. Each position represents a power of two, and computers use binary to represent information.',
  ),
  choice(
    'direction-v1',
    'Logic',
    'Which way now?',
    'You face north, turn right, and then turn right again. Which direction are you facing?',
    ['North', 'East', 'South', 'West'],
    2,
    [
      'The first turn makes you face east.',
      'Two right-angle turns make half a full turn.',
    ],
    'The first right turn changes north to east. The second changes east to south.',
  ),
  short(
    'letter-v1',
    'Wordplay',
    'Hidden in plain sight',
    'Which letter appears once in “minute”, twice in “moment”, and never in “a thousand years”?',
    ['m', 'letter m', 'the letter m'],
    [
      'Look at the written words, not the lengths of time.',
      'Compare the letters in minute and moment.',
    ],
    'The letter M appears once in minute, twice in moment, and not at all in a thousand years.',
  ),
  short(
    'short-v1',
    'Wordplay',
    'A little word trick',
    'Which five-letter word becomes “shorter” when you add two letters?',
    ['short'],
    [
      'The question is about the word itself, not its physical length.',
      'Add “er” to a word meaning “not long”.',
    ],
    'SHORT becomes SHORTER when ER is added. The resulting word is longer in letters, but its meaning is “shorter”.',
  ),
  choice(
    'dictionary-v1',
    'Wordplay',
    'Put words in order',
    'Which word comes first in English dictionary order?',
    ['Planet', 'Plant', 'Plate', 'Play'],
    0,
    [
      'All four words begin with “pla”.',
      'After the shared letters, compare the next letters from left to right.',
    ],
    'Planet comes first. Planet and plant share “plan”; their next letters are E and T, so planet comes before plant. Both come before plate and play.',
  ),
  choice(
    'symmetry-v1',
    'Mathematics',
    'Looking both ways',
    'How many lines of symmetry does a square have?',
    ['One', 'Two', 'Four', 'Eight'],
    2,
    [
      'Include the diagonal lines.',
      'There are two diagonals and two lines through opposite side midpoints.',
    ],
    'A square has four lines of symmetry: two diagonals and two lines joining the midpoints of opposite sides.',
  ),
  choice(
    'prime-v1',
    'Mathematics',
    'A special number',
    'Which of these is a prime number?',
    ['21', '27', '29', '33'],
    2,
    [
      'A prime number has exactly two positive factors: 1 and itself.',
      'Three of these numbers are divisible by 3 or 7.',
    ],
    '29 is prime. The others are composite: 21 = 3 × 7, 27 = 3 × 9, and 33 = 3 × 11.',
  ),
  choice(
    'balance-v1',
    'Logic',
    'Same weight, different things',
    'Which is heavier: 1 kilogram of cotton or 1 kilogram of iron?',
    ['Cotton', 'Iron', 'They weigh the same', 'It cannot be compared'],
    2,
    [
      'The material changes the volume, not the stated mass.',
      'Both amounts are measured as 1 kilogram.',
    ],
    'They have the same mass: 1 kilogram. Cotton occupies more space because it has a lower density than iron.',
  ),
]

const generators = [
  (n) => {
    const start = (n % 8) + 2,
      step = (n % 5) + 3
    return short(
      'sequence-v1',
      'Mathematics',
      'Find the pattern',
      `What comes next? ${[0, 1, 2, 3].map((i) => start + i * step).join(', ')}, …`,
      [start + 4 * step],
      ['Compare neighbouring numbers.', `Each number increases by ${step}.`],
      `Add ${step} each time. ${start + 3 * step} + ${step} = ${start + 4 * step}.`,
    )
  },
  (n) => {
    const children = (n % 6) + 4
    const answer = (children * (children - 1)) / 2
    return short(
      'handshakes-v1',
      'Logic',
      'Nice to meet you',
      `${children} friends each shake hands with every other friend exactly once. How many handshakes happen?`,
      [answer],
      [
        'Count pairs of friends, not individual people.',
        'Multiply the number of people by one less than that number, then divide by 2.',
      ],
      `Each of ${children} people has ${children - 1} partners. That counts each handshake twice, so ${children} × ${children - 1} ÷ 2 = ${answer}.`,
    )
  },
  (n) => {
    const amount = ((n % 8) + 2) * 20
    return short(
      'percent-v1',
      'Mathematics',
      'A quick discount',
      `A notebook costs ₹${amount}. It has a 25% discount. How much is the discount in rupees?`,
      [amount / 4, `₹${amount / 4}`, `${amount / 4} rupees`],
      ['25% is one quarter.', 'Divide the original price by 4.'],
      `25% = 1/4, so the discount is ₹${amount} ÷ 4 = ₹${amount / 4}. The question asks for the discount, not the final price.`,
      'Easy',
    )
  },
  (n) => {
    const a = (n % 9) + 3
    return short(
      'rectangle-v1',
      'Mathematics',
      'Around the garden',
      `A rectangular garden is ${a + 3} metres long and ${a} metres wide. What is its perimeter in metres?`,
      [4 * a + 6, `${4 * a + 6} m`, `${4 * a + 6} metres`],
      [
        'A perimeter is the distance around the outside.',
        'Add length and width, then double the result.',
      ],
      `Perimeter = 2 × (length + width) = 2 × (${a + 3} + ${a}) = ${4 * a + 6} metres.`,
    )
  },
  (n) => {
    const end = (n % 7) + 5
    return short(
      'sum-v1',
      'Mathematics',
      'Add it up',
      `What is the sum of the whole numbers from 1 to ${end}, including both ends?`,
      [(end * (end + 1)) / 2],
      [
        'Try pairing the first and last numbers.',
        'The formula for 1 + 2 + … + n is n × (n + 1) ÷ 2.',
      ],
      `The sum is ${end} × ${end + 1} ÷ 2 = ${(end * (end + 1)) / 2}. Pairing the ends is a useful way to see why the formula works.`,
    )
  },
  (n) => {
    const side = (n % 6) + 4
    return short(
      'square-v1',
      'Mathematics',
      'Inside the square',
      `A square has a side length of ${side} centimetres. What is its area in square centimetres?`,
      [side * side, `${side * side} cm2`, `${side * side} cm²`],
      [
        'Area measures the space inside a shape.',
        'For a square, multiply the side length by itself.',
      ],
      `Area = side × side = ${side} × ${side} = ${side * side} square centimetres.`,
      'Easy',
    )
  },
]

export function puzzleForDay(day) {
  const ordinal = Math.floor(Date.parse(day + 'T00:00:00Z') / 86400000)
  const count = bank.length + generators.length,
    cycle = Math.floor(ordinal / count)
  const slots = Array.from({ length: count }, (_, i) => i).sort((a, b) =>
    hash(`daily-v1:${cycle}:${a}`).localeCompare(
      hash(`daily-v1:${cycle}:${b}`),
    ),
  )
  const index = slots[ordinal % count]
  const seed = parseInt(hash(day).slice(0, 8), 16)
  const puzzle =
    index < bank.length ? bank[index] : generators[index - bank.length](seed)
  return {
    ...puzzle,
    options: [...puzzle.options].sort((a, b) =>
      hash(day + a.value).localeCompare(hash(day + b.value)),
    ),
  }
}
