import { fail } from '../http/validation.js'

// Keep older records readable without rewriting questions, keys, drafts or grades.
export function splitParts(text) {
  let matches = [
    ...text.matchAll(
      /(?:\*\*)?\bpart\s+([a-f])\b(?:\*\*)?[ \t]*(?:\([^\n)]{0,60}\))?[ \t]*[:.)=\-\u2013\u2014]?[ \t]*(?:\*\*)?[ \t]*/gi,
    ),
  ]
  if (matches.length < 2)
    matches = [...text.matchAll(/(?:^|\n)\s*(?:\(([a-f])\)|([a-f])[).])\s*/gi)]
  if (matches.length < 2 || matches.length > 5) return null
  const labels = matches.map((m) => (m[1] || m[2]).toLowerCase())
  if (new Set(labels).size !== labels.length) return null
  return {
    instructions: text.slice(0, matches[0].index).trim(),
    parts: matches.map((m, i) => ({
      label: labels[i],
      text: text
        .slice(m.index + m[0].length, matches[i + 1]?.index ?? text.length)
        .trim(),
    })),
  }
}
export function questionFormat(content) {
  if (content.formatVersion === 2)
    return {
      instructions: content.instructions,
      questions: content.questions,
      legacy: false,
    }
  const split = splitParts(content.prompt)
  const questions = split
    ? split.parts.map((part) => ({
        id: 'legacy_part_' + part.label,
        type: 'reasoning',
        prompt: part.text,
        rubricPoints: [],
        hint: '',
        options: [],
        partLabel: part.label.toUpperCase(),
      }))
    : [
        {
          id: 'legacy_written',
          type: 'reasoning',
          prompt: content.prompt,
          rubricPoints: content.rubricPoints || [],
          hint: '',
          options: [],
        },
      ]
  if (content.checkQuestion)
    questions.push({
      id: 'legacy_check',
      type: 'multiple_choice',
      prompt: content.checkQuestion.prompt,
      rubricPoints: [],
      hint: content.checkQuestion.hint || '',
      options: content.checkQuestion.options,
    })
  return { legacy: true, instructions: split?.instructions || '', questions }
}
export function displayedAnswers(content, response = {}) {
  const { questions } = questionFormat(content)
  if (Array.isArray(response.answers))
    return {
      answers: questions.map(
        (q) =>
          response.answers.find((a) => a.questionId === q.id) || {
            questionId: q.id,
            text: '',
            selectedOption: null,
          },
      ),
      legacyCombinedDraft: response.legacyCombinedDraft || '',
    }
  const written = questions.filter((q) => q.type !== 'multiple_choice'),
    split = splitParts(response.draftText || '')
  const mapped =
    split &&
    written.every((q) =>
      split.parts.some((p) => p.label.toUpperCase() === q.partLabel),
    )
  return {
    answers: questions.map((q) => ({
      questionId: q.id,
      text:
        q.type === 'multiple_choice'
          ? ''
          : written.length === 1
            ? response.draftText || ''
            : mapped
              ? split.parts.find((p) => p.label.toUpperCase() === q.partLabel)
                  .text
              : '',
      selectedOption:
        q.type === 'multiple_choice' ? response.selectedOption || null : null,
    })),
    legacyCombinedDraft:
      written.length > 1 && !mapped ? response.draftText || '' : '',
  }
}
export function validatedResponse(
  content,
  response,
  complete = false,
  previous = {},
) {
  if (!Array.isArray(response.answers)) {
    if (content.formatVersion === 2)
      fail('Refresh Tasks and answer each numbered question separately.', 400)
    response = {
      ...displayedAnswers(content, response),
      confidence: response.confidence,
    }
  }
  const { questions } = questionFormat(content),
    ids = new Set(questions.map((q) => q.id))
  if (
    new Set(response.answers.map((a) => a.questionId)).size !==
      response.answers.length ||
    response.answers.some((a) => !ids.has(a.questionId))
  )
    fail('Answer IDs do not match this homework.', 400)
  const answers = questions.map((q, index) => {
    const a = response.answers.find((a) => a.questionId === q.id) || {
      questionId: q.id,
      text: '',
      selectedOption: null,
    }
    if (q.type === 'multiple_choice') {
      if (
        a.text.trim() ||
        (a.selectedOption && !q.options.some((o) => o.id === a.selectedOption))
      )
        fail(`Choose a valid option for question ${index + 1}.`, 400)
      if (complete && !a.selectedOption)
        fail(`Answer question ${index + 1} before submitting.`, 400)
    } else {
      if (a.selectedOption)
        fail(
          `Write a response for question ${index + 1}; it is not multiple choice.`,
          400,
        )
      if (complete && !a.text.trim())
        fail(`Write your answer for question ${index + 1}.`, 400)
    }
    return { ...a, text: a.text.trim() }
  })
  const legacy = content.formatVersion !== 2
  const written = questions.filter((q) => q.type !== 'multiple_choice')
  return {
    answers,
    confidence: response.confidence,
    ...(legacy
      ? {
          legacyOriginalDraft:
            previous.legacyOriginalDraft || previous.draftText || '',
          legacyCombinedDraft: displayedAnswers(content, previous)
            .legacyCombinedDraft,
          draftText:
            written.length === 1
              ? answers.find((a) => a.questionId === written[0].id).text
              : written
                  .map(
                    (q) =>
                      `${q.partLabel ? 'Part ' + q.partLabel : q.id}:\n${answers.find((a) => a.questionId === q.id).text}`,
                  )
                  .join('\n\n'),
          selectedOption:
            answers.find((a) => a.questionId === 'legacy_check')
              ?.selectedOption || null,
        }
      : {}),
  }
}
export function buildReview(row, key) {
  const format = questionFormat(row.content),
    display = displayedAnswers(row.content, row.response)
  if (!format.legacy)
    return {
      taskId: row.id,
      title: row.content.title,
      score: row.score,
      feedback: row.feedback,
      submittedAt: row.submitted_at,
      questions: format.questions.map((q) => {
        const k = key.questions.find((k) => k.questionId === q.id),
          answer = display.answers.find((a) => a.questionId === q.id)
        return {
          questionId: q.id,
          type: q.type,
          prompt: q.prompt,
          studentAnswer:
            q.type === 'multiple_choice'
              ? q.options.find((o) => o.id === answer.selectedOption)?.label ||
                ''
              : answer.text,
          expectedAnswer:
            q.type === 'multiple_choice'
              ? q.options.find((o) => o.id === k.correctOption)?.label
              : k.answerType === 'exact'
                ? k.acceptedAnswers[0]
                : k.solution,
          explanation: k.solution,
          criteria: k.rubric.map((r, i) => ({
            target: q.rubricPoints[i],
            expected: r.expected,
            possible: r.maxPoints,
          })),
          result:
            row.feedback?.questions?.find((g) => g.questionId === q.id) || null,
        }
      }),
    }
  return {
    taskId: row.id,
    title: row.content.title,
    score: row.score,
    feedback: row.feedback,
    submittedAt: row.submitted_at,
    legacy: true,
    originalQuestion: row.content.prompt,
    originalWrittenAnswer: row.response.draftText || '',
    questions: format.questions.map((q) => ({
      questionId: q.id,
      type: q.type,
      prompt: q.prompt,
      studentAnswer:
        q.type === 'multiple_choice'
          ? q.options.find(
              (o) =>
                o.id ===
                display.answers.find((a) => a.questionId === q.id)
                  .selectedOption,
            )?.label || ''
          : display.answers.find((a) => a.questionId === q.id).text,
      ...(q.type === 'multiple_choice'
        ? {
            expectedAnswer:
              q.options.find((o) => o.id === key.correctOption)?.label || '',
          }
        : {}),
    })),
    expectedWrittenAnswer:
      key.answerType === 'exact' ? key.acceptedAnswers[0] : null,
    writtenRubric: key.rubric.map((r, i) => ({
      target: row.content.rubricPoints[i],
      expected: r.expected,
      possible: r.maxPoints,
    })),
  }
}

// Keep chat context bounded; the review endpoint/page always retain the full original.
export function reviewForContext(review, query = '') {
  if (!review?.taskId) return review
  const value = structuredClone(review)
  value.questions = value.questions.map((q, i) => ({
    ...q,
    questionNumber: i + 1,
  }))
  const match = query.match(/\b(?:question|q)\s*([1-6])\b|\bpart\s+([a-f])\b/i)
  const number = match
    ? Number(match[1]) || match[2].toLowerCase().charCodeAt(0) - 96
    : null
  if (number && value.questions[number - 1]) {
    value.questions = [value.questions[number - 1]]
    value.focusedQuestion = number
    if (value.legacy && value.questions[0].studentAnswer) {
      delete value.originalWrittenAnswer
      delete value.originalQuestion
    }
  }
  for (const question of value.questions) {
    if (question.explanation === question.expectedAnswer)
      delete question.explanation
    // The worked solution supplies the expected reasoning, avoiding repeated key text.
    if (!value.legacy)
      question.criteria = question.criteria.map(({ target, possible }) => ({
        target,
        possible,
      }))
  }
  const fields = value.questions.flatMap((q) =>
    ['studentAnswer', 'expectedAnswer', 'explanation', 'prompt']
      .filter((k) => typeof q[k] === 'string')
      .map((k) => ({
        object: q,
        key: k,
        name: `Question ${q.questionNumber}: ${k}`,
      })),
  )
  if (value.originalWrittenAnswer)
    fields.push({
      object: value,
      key: 'originalWrittenAnswer',
      name: 'Original combined response',
    })
  while (JSON.stringify(value).length > 14000) {
    const largest = fields
      .filter((f) => f.object[f.key].length > 800)
      .sort((a, b) => b.object[b.key].length - a.object[a.key].length)[0]
    if (!largest) break
    largest.object[largest.key] = largest.object[largest.key].slice(
      0,
      Math.max(800, Math.floor(largest.object[largest.key].length / 2)),
    )
    value.truncatedFields = [
      ...new Set([...(value.truncatedFields || []), largest.name]),
    ]
  }
  return value
}
