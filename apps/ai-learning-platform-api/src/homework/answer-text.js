// Canonicalize keyboard-friendly notation for exact-answer checks as well as aliases.
export const normalizedAnswer = (value) =>
  value
    .normalize('NFKC')
    .toLowerCase()
    .trim()
    .replace(/\b(?:does not belong to|is not an element of|not in)\b/g, '∉')
    .replace(/\b(?:belongs to|is an element of|is in)\b/g, '∈')
    .replace(/\b(?:less than or equal to|at most)\b/g, '≤')
    .replace(/\b(?:greater than or equal to|at least)\b/g, '≥')
    .replace(/\b(?:not equal to)\b/g, '≠')
    .replace(/\s*([∈∉≤≥≠=<>])\s*/g, '$1')
    .replace(/\s+/g, ' ')
    .replace(/[.!?]+$/, '')
