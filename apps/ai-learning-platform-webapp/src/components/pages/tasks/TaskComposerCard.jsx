import { useState } from 'react'
import HomeworkAnswerInput from './HomeworkAnswerInput.jsx'
import { CONFIDENCE_OPTIONS, STATUS_META } from './tasksData.js'
function QuestionCard({
  task,
  question,
  index,
  answer,
  busy,
  submitted,
  onChange,
}) {
  const [showHint, setShowHint] = useState(false)
  const review = task.review?.questions.find(
    (q) => q.questionId === question.id,
  )
  const id = `task-${task.id}-${question.id}`
  const value = answer || { text: '', selectedOption: null }
  return (
    <section
      className="rounded-2xl border border-slate-200 bg-white p-4 sm:p-5"
      aria-labelledby={id + '-title'}
    >
      <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
        <h3 id={id + '-title'} className="text-sm font-semibold text-slate-900">
          Question {index + 1}
          {question.partLabel ? ` (original Part ${question.partLabel})` : ''}
        </h3>
        <span className="rounded-full bg-slate-100 px-2.5 py-1 text-[10px] font-semibold text-slate-500">
          {question.type === 'multiple_choice'
            ? 'Choose one option'
            : question.type === 'reasoning'
              ? 'Reasoning / show your working'
              : 'Short answer'}
        </span>
      </div>
      <p className="text-[13.5px] leading-7 whitespace-pre-wrap text-slate-800">
        {question.prompt}
      </p>
      {question.rubricPoints.length > 0 && (
        <ul className="mt-3 space-y-1 text-xs text-slate-500">
          {question.rubricPoints.map((target, i) => (
            <li key={i}>- {target}</li>
          ))}
        </ul>
      )}
      {question.hint && !submitted && (
        <div className="mt-3">
          <button
            type="button"
            onClick={() => setShowHint(!showHint)}
            className="text-xs font-semibold text-emerald-700"
          >
            {showHint ? 'Hide hint' : 'Show a hint'}
          </button>
          {showHint && (
            <p className="mt-2 rounded-xl bg-emerald-50 p-3 text-xs leading-6 text-emerald-900">
              {question.hint}
            </p>
          )}
        </div>
      )}
      <div className="mt-4">
        {submitted ? (
          <div className="rounded-xl bg-slate-50 p-3">
            <p className="mb-1 text-[11px] font-semibold text-slate-500">
              Your submitted answer
            </p>
            <p className="text-sm leading-7 whitespace-pre-wrap text-slate-800">
              {review?.studentAnswer ||
                (question.type === 'multiple_choice'
                  ? question.options.find((o) => o.id === value.selectedOption)
                      ?.label
                  : value.text) ||
                'See the original combined response below.'}
            </p>
          </div>
        ) : question.type === 'multiple_choice' ? (
          <fieldset disabled={busy}>
            <legend className="mb-2 text-xs font-semibold text-slate-600">
              Select one answer for question {index + 1}
            </legend>
            <div className="space-y-2">
              {question.options.map((option) => (
                <label
                  key={option.id}
                  className={`flex cursor-pointer items-start gap-3 rounded-xl border px-3.5 py-3 text-sm has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-emerald-600 ${value.selectedOption === option.id ? 'border-emerald-500 bg-emerald-50' : 'border-slate-200'}`}
                >
                  <input
                    type="radio"
                    name={id}
                    value={option.id}
                    checked={value.selectedOption === option.id}
                    onChange={() =>
                      onChange({ selectedOption: option.id, text: '' })
                    }
                    className="mt-1 accent-emerald-600"
                  />
                  <span>{option.label}</span>
                </label>
              ))}
            </div>
          </fieldset>
        ) : (
          <div>
            <label
              htmlFor={id + '-answer'}
              className="mb-2 block text-xs font-semibold text-slate-600"
            >
              Your answer to question {index + 1}
            </label>
            <HomeworkAnswerInput
              id={id + '-answer'}
              reasoning={question.type === 'reasoning'}
              value={value.text}
              disabled={busy}
              onChange={(text) => onChange({ text, selectedOption: null })}
            />
            <p className="mt-1 text-[10px] text-slate-400">
              {value.text.length} / 4,000 characters - Saved separately for this
              question
            </p>
          </div>
        )}
      </div>
      {submitted && review?.result && (
        <div className="mt-3 rounded-xl border border-emerald-100 bg-emerald-50 p-3">
          <p className="text-xs font-semibold text-emerald-900">
            {review.result.earned} / {review.result.possible} points
          </p>
          <p className="mt-1 text-xs leading-6 text-emerald-900">
            {review.result.feedback}
          </p>
        </div>
      )}
      {submitted && (review?.expectedAnswer || review?.explanation) && (
        <details className="mt-4 rounded-xl border border-indigo-100 bg-indigo-50/50 p-3">
          <summary className="cursor-pointer text-xs font-semibold text-indigo-800">
            Correct answer and explanation
          </summary>
          {review.expectedAnswer && (
            <p className="mt-3 text-sm leading-7 whitespace-pre-wrap text-slate-700">
              {review.expectedAnswer}
            </p>
          )}
          {review.explanation &&
            review.explanation !== review.expectedAnswer && (
              <p className="mt-2 text-sm leading-7 whitespace-pre-wrap text-slate-600">
                {review.explanation}
              </p>
            )}
        </details>
      )}
    </section>
  )
}

export default function TaskComposerCard({
  task,
  busy = false,
  draftFeedback,
  onChangeAnswer,
  onSelectConfidence,
  onSaveDraft,
  onSubmitInApp,
  onSelectNextOpen,
  hasNextOpenTask,
  onDiscuss,
  onClose,
}) {
  if (!task) return null
  const submitted = task.status === 'submitted',
    meta = STATUS_META[task.status] || STATUS_META.ready
  const canSubmit =
    !busy &&
    task.questions.every((q) => {
      const a = task.answers.find((a) => a.questionId === q.id)
      return q.type === 'multiple_choice'
        ? !!a?.selectedOption
        : !!a?.text.trim()
    })
  return (
    <fieldset
      disabled={busy}
      aria-label="In-app task workspace"
      className="min-w-0 rounded-xl border border-slate-200 border-t-2 border-t-emerald-600 bg-white p-5 sm:p-6"
    >
      <header>
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <p className="text-[11px] font-semibold text-emerald-700">
              {task.subject} - {task.chapter} - ~{task.estimatedMinutes} min
            </p>
            <h2 className="font-display mt-2 text-lg font-semibold text-slate-900">
              {task.title}
            </h2>
          </div>
          <div className="flex items-center gap-2">
            <span
              className={
                'rounded-full border px-2.5 py-1 text-[11px] font-semibold ' +
                meta.pillClass
              }
            >
              {meta.label}
            </span>
            {onClose && (
              <button
                type="button"
                onClick={onClose}
                disabled={false}
                className="rounded-lg border border-slate-200 px-2.5 py-1 text-[11px] font-semibold text-slate-600 transition hover:bg-slate-50 hover:text-slate-900"
              >
                Hide
              </button>
            )}
          </div>
        </div>
        <p className="mt-3 rounded-xl bg-emerald-50 p-3 text-xs leading-6 text-emerald-900">
          {task.assignedContext}
        </p>
        <p
          className={
            'mt-3 text-xs font-semibold ' +
            (task.isPastDue ? 'text-rose-700' : 'text-slate-500')
          }
        >
          Due{' '}
          {new Date(task.dueAt).toLocaleString('en-IN', {
            timeZone: 'Asia/Kolkata',
          })}{' '}
          IST{task.isPastDue ? ' - Past due' : ''}
        </p>
        <p className="mt-3 text-xs leading-6 text-slate-500">
          {submitted
            ? 'Review each submitted answer below. Your original submission and score stay unchanged.'
            : 'Answer each question in its own field. Choice questions need only a selection; reasoning questions need written working.'}
        </p>
      </header>
      {task.legacyRubric?.length > 0 && !submitted && (
        <aside className="mt-4 rounded-xl bg-slate-50 p-3">
          <p className="text-xs font-semibold text-slate-600">
            Learning targets for this older task
          </p>
          <ul className="mt-2 list-inside list-disc space-y-1 text-xs text-slate-500">
            {task.legacyRubric.map((point, index) => (
              <li key={index}>{point}</li>
            ))}
          </ul>
        </aside>
      )}
      {task.instructions && (
        <div className="mt-4 rounded-xl bg-slate-50 p-3 text-sm leading-7 whitespace-pre-wrap text-slate-700">
          {task.instructions}
        </div>
      )}
      {task.legacyCombinedDraft && !submitted && (
        <aside className="mt-4 rounded-xl border border-amber-200 bg-amber-50 p-4 text-xs leading-6 text-amber-900">
          <p className="font-semibold">
            Your earlier combined draft is preserved
          </p>
          <p>
            This older task used one shared answer box. Put each response in its
            matching question field below before submitting.
          </p>
          <p className="mt-2 whitespace-pre-wrap">{task.legacyCombinedDraft}</p>
        </aside>
      )}
      <div className="mt-5 space-y-4">
        {task.questions.map((question, index) => (
          <QuestionCard
            key={task.id + question.id}
            task={task}
            question={question}
            index={index}
            answer={task.answers.find((a) => a.questionId === question.id)}
            busy={busy}
            submitted={submitted}
            onChange={(patch) => onChangeAnswer(question.id, patch)}
          />
        ))}
      </div>
      {submitted && task.review?.legacy && (
        <div className="mt-4 rounded-xl border border-indigo-100 bg-indigo-50/50 p-4">
          <h3 className="text-xs font-semibold text-indigo-900">
            Review of this older task
          </h3>
          <p className="mt-2 text-xs leading-6 text-slate-600">
            This task originally stored one combined written response. The
            original text and marking criteria are preserved; no new
            per-question scores have been invented.
          </p>
          <details className="mt-3 text-xs">
            <summary className="cursor-pointer font-semibold text-indigo-800">
              Your original combined response
            </summary>
            <p className="mt-2 leading-7 whitespace-pre-wrap">
              {task.review.originalWrittenAnswer}
            </p>
          </details>
          {task.review.expectedWrittenAnswer && (
            <p className="mt-3 text-sm whitespace-pre-wrap">
              Expected answer: {task.review.expectedWrittenAnswer}
            </p>
          )}
          <ul className="mt-3 space-y-3">
            {task.review.writtenRubric.map((criterion, index) => (
              <li key={index} className="text-xs leading-7">
                <strong>{criterion.target}</strong>
                <p className="whitespace-pre-wrap">{criterion.expected}</p>
              </li>
            ))}
          </ul>
        </div>
      )}
      {!submitted && (
        <div className="mt-4">
          <p className="text-xs font-semibold text-slate-600">
            How clear does this concept feel?
          </p>
          <div className="mt-2 flex flex-wrap gap-2">
            {CONFIDENCE_OPTIONS.map((level) => (
              <button
                key={level.id}
                type="button"
                onClick={() => onSelectConfidence(level.id)}
                className={`rounded-full border px-3 py-1 text-xs ${task.confidence === level.id ? 'border-emerald-600 bg-emerald-600 text-white' : 'border-slate-200 text-slate-600'}`}
              >
                {level.label}
              </button>
            ))}
          </div>
        </div>
      )}
      {task.status === 'grading' && (
        <p role="status" className="mt-4 text-sm text-emerald-700">
          Grading each saved answer against its own question...
        </p>
      )}
      {submitted && (
        <div role="status" className="mt-4 rounded-xl bg-emerald-50 p-4">
          <p className="text-sm font-semibold text-emerald-900">
            Score: {task.score}% - Submission final
          </p>
          <p className="mt-1 text-xs text-emerald-800">
            Submitted{' '}
            {new Date(task.submittedAt).toLocaleString('en-IN', {
              timeZone: 'Asia/Kolkata',
            })}
          </p>
          {onDiscuss && (
            <button
              type="button"
              onClick={() => onDiscuss(task)}
              className="mt-3 rounded-lg bg-emerald-600 px-3 py-2 text-xs font-semibold text-white"
            >
              Ask tutor to review my answers
            </button>
          )}
        </div>
      )}
      <div className="mt-5 flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 pt-4">
        {submitted ? (
          hasNextOpenTask && (
            <button
              type="button"
              onClick={onSelectNextOpen}
              className="rounded-xl bg-emerald-600 px-4 py-2 text-xs font-semibold text-white"
            >
              Next open task
            </button>
          )
        ) : (
          <>
            <div>
              <button
                type="button"
                onClick={onSaveDraft}
                disabled={busy}
                className="rounded-xl border border-slate-200 px-4 py-2 text-xs font-semibold text-slate-600"
              >
                Save draft
              </button>
              {draftFeedback && (
                <p className="mt-2 text-[11px] text-emerald-700">
                  {draftFeedback}
                </p>
              )}
            </div>
            <button
              type="button"
              onClick={onSubmitInApp}
              disabled={!canSubmit}
              className="rounded-xl bg-emerald-600 px-4 py-2 text-xs font-semibold text-white disabled:bg-slate-200 disabled:text-slate-400"
            >
              {busy ? 'Grading...' : 'Submit all answers'}
            </button>
          </>
        )}
      </div>
    </fieldset>
  )
}
