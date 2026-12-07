import { Icon, SelectField } from '../ui/Field.jsx'
import MultiSelectDropdown from '../ui/dropdown/MultiSelectDropdown.jsx'
import { labelClass, optionalBadgeClass } from '../ui/styles.js'

export default function PreferencesStep({
  options,
  preferences,
  setPreferences,
  errors,
  showSubjectInterests = true,
}) {
  const update = (changes) =>
    setPreferences((prev) => ({ ...prev, ...changes }))
  return (
    <>
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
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
      <div className="flex items-center gap-3 rounded-xl border border-slate-200/80 bg-slate-50/90 px-4 py-3 text-xs text-slate-600">
        <span className="text-slate-500">
          <Icon name="independent" size={17} />
        </span>
        <span className="flex w-full flex-col justify-between gap-1 sm:flex-row sm:items-center">
          <span>Indian Standard Time</span>
          <strong className="font-semibold text-slate-700">
            Asia/Kolkata · UTC+05:30
          </strong>
        </span>
      </div>
      <fieldset className="m-0 min-w-0 border-0 p-0">
        <legend className={`${labelClass} mb-1`}>
          What brings you here?{' '}
          <span className={optionalBadgeClass}>Choose any</span>
        </legend>
        <p className="mb-3 text-xs leading-relaxed text-slate-500">
          Your goals help us understand what matters to you.
        </p>
        <MultiSelectDropdown
          label="Learning goals"
          optional
          options={options.learning_goals}
          value={preferences.goal_ids}
          onChange={(goal_ids) => update({ goal_ids })}
          placeholder="Choose your learning goals"
          allowSearch={false}
          error={errors['preferences.goal_ids']}
        />
      </fieldset>
      {showSubjectInterests && (
        <fieldset className="m-0 min-w-0 border-0 p-0">
          <legend className={`${labelClass} mb-1`}>
            Make room for your interests{' '}
            <span className={optionalBadgeClass}>Optional</span>
          </legend>
          <p className="mb-3 text-xs leading-relaxed text-slate-500">
            Pick your subjects. You can be curious about more than one thing.
          </p>
          <MultiSelectDropdown
            label="Subjects and interests"
            optional
            options={options.subjects}
            value={preferences.subjects.map((subject) => subject.subject_id)}
            onChange={(ids) =>
              update({
                subjects: ids.map(
                  (id) =>
                    preferences.subjects.find(
                      (subject) => subject.subject_id === id,
                    ) ?? { subject_id: id, interest_level: 3 },
                ),
              })
            }
            placeholder="Choose subjects to explore"
            allowSearch
            searchPlaceholder="Find a subject…"
            error={errors['preferences.subjects']}
          />
        </fieldset>
      )}
      {showSubjectInterests && preferences.subjects.length > 0 && (
        <div className="grid gap-3 rounded-xl border border-slate-200/80 bg-slate-50/70 p-4">
          <p className="m-0 border-b border-slate-200/80 pb-2 text-xs font-semibold tracking-wider text-slate-500 uppercase">
            How interested are you?
          </p>
          {preferences.subjects.map((subject) => (
            <div
              className="grid grid-cols-[minmax(95px,1fr)_90px_38px] items-center gap-3 text-xs font-medium text-slate-700 sm:grid-cols-[minmax(110px,1fr)_120px_42px]"
              key={subject.subject_id}
            >
              <label htmlFor={`interest-${subject.subject_id}`}>
                {
                  options.subjects.find((s) => s.id === subject.subject_id)
                    ?.name
                }
              </label>
              <input
                id={`interest-${subject.subject_id}`}
                type="range"
                className="w-full"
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
              <output
                htmlFor={`interest-${subject.subject_id}`}
                className="inline-flex items-center justify-center rounded-md border border-slate-200 bg-white px-2 py-0.5 text-[11px] font-semibold text-slate-700 tabular-nums"
              >
                {subject.interest_level}/5
              </output>
            </div>
          ))}
        </div>
      )}
    </>
  )
}
