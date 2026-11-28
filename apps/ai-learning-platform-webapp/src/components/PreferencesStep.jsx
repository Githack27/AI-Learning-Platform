import { useState } from 'react'
import { Field, Icon, SelectField } from './Field.jsx'

export default function PreferencesStep({
  options,
  preferences,
  setPreferences,
  errors,
}) {
  const [search, setSearch] = useState('')
  const update = (changes) =>
    setPreferences((prev) => ({ ...prev, ...changes }))
  function toggleGoal(id) {
    update({
      goal_ids: preferences.goal_ids.includes(id)
        ? preferences.goal_ids.filter((v) => v !== id)
        : [...preferences.goal_ids, id],
    })
  }
  function toggleSubject(id) {
    update({
      subjects: preferences.subjects.some((v) => v.subject_id === id)
        ? preferences.subjects.filter((v) => v.subject_id !== id)
        : [...preferences.subjects, { subject_id: id, interest_level: 3 }],
    })
  }
  return (
    <>
      <div className="form-grid">
        <SelectField
          label="Preferred language"
          optional
          options={options.languages}
          value={preferences.preferred_language_id ?? ''}
          onChange={(e) =>
            update({
              preferred_language_id: e.target.value
                ? Number(e.target.value)
                : null,
            })
          }
          placeholder="No preference"
          error={errors['preferences.preferred_language_id']}
        />
        <SelectField
          label="Date format"
          required
          value={preferences.date_format}
          onChange={(e) => update({ date_format: e.target.value })}
          options={[
            { id: 'DD/MM/YYYY', name: 'DD/MM/YYYY — Day first' },
            { id: 'MM/DD/YYYY', name: 'MM/DD/YYYY — Month first' },
            { id: 'YYYY-MM-DD', name: 'YYYY-MM-DD — Year first' },
          ]}
          error={errors['preferences.date_format']}
        />
      </div>
      <div className="timezone-note">
        <Icon name="independent" size={18} />
        <span>
          Indian Standard Time <strong>Asia/Kolkata · UTC+05:30</strong>
        </span>
      </div>
      <fieldset className="choice-fieldset">
        <legend>
          What brings you here? <span className="optional">Choose any</span>
        </legend>
        <p className="section-hint">
          Your goals help us understand what matters to you.
        </p>
        <div className="goal-grid">
          {options.learning_goals.map((goal) => (
            <label
              key={goal.id}
              className={`goal-option ${preferences.goal_ids.includes(goal.id) ? 'selected' : ''}`}
            >
              <input
                type="checkbox"
                checked={preferences.goal_ids.includes(goal.id)}
                onChange={() => toggleGoal(goal.id)}
              />
              <span className="checkbox-indicator">
                {preferences.goal_ids.includes(goal.id) && (
                  <Icon name="check" size={13} />
                )}
              </span>
              {goal.name}
            </label>
          ))}
        </div>
      </fieldset>
      <fieldset className="choice-fieldset">
        <legend>
          Make room for your interests{' '}
          <span className="optional">Optional</span>
        </legend>
        <p className="section-hint">
          Pick your subjects. You can be curious about more than one thing.
        </p>
        <Field
          label="Search subjects"
          type="search"
          placeholder="Find a subject"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
        />
        <div className="subject-chips">
          {options.subjects
            .filter((s) => s.name.toLowerCase().includes(search.toLowerCase()))
            .map((subject) => (
              <button
                className={`subject-chip ${preferences.subjects.some((s) => s.subject_id === subject.id) ? 'selected' : ''}`}
                key={subject.id}
                type="button"
                aria-pressed={preferences.subjects.some(
                  (s) => s.subject_id === subject.id,
                )}
                onClick={() => toggleSubject(subject.id)}
              >
                {subject.name}
              </button>
            ))}
        </div>
        {!options.subjects.some((s) =>
          s.name.toLowerCase().includes(search.toLowerCase()),
        ) && (
          <p className="field-hint">
            No subjects found. Try a different search.
          </p>
        )}
      </fieldset>
      {preferences.subjects.length > 0 && (
        <div className="interest-levels">
          <p className="section-label">How interested are you?</p>
          {preferences.subjects.map((subject) => (
            <div className="interest-row" key={subject.subject_id}>
              <label htmlFor={`interest-${subject.subject_id}`}>
                {
                  options.subjects.find((s) => s.id === subject.subject_id)
                    ?.name
                }
              </label>
              <input
                id={`interest-${subject.subject_id}`}
                type="range"
                min={1}
                max={5}
                value={subject.interest_level}
                aria-valuetext={`${subject.interest_level} out of 5`}
                onChange={(e) =>
                  update({
                    subjects: preferences.subjects.map((s) =>
                      s.subject_id === subject.subject_id
                        ? { ...s, interest_level: Number(e.target.value) }
                        : s,
                    ),
                  })
                }
              />
              <output htmlFor={`interest-${subject.subject_id}`}>
                {subject.interest_level}/5
              </output>
            </div>
          ))}
        </div>
      )}
    </>
  )
}
