import { useEffect, useState } from 'react'
import { api } from '../../lib/api.js'
import { Field, Icon, SelectField } from '../ui/Field.jsx'
import {
  errorClass,
  hintClass,
  inputBaseClass,
  inputErrorClass,
  inputNormalClass,
  labelClass,
  optionalBadgeClass,
  textButtonClass,
} from '../ui/styles.js'

const descriptions = {
  SCHOOL: 'Build strong foundations',
  COLLEGE: 'Go beyond the classroom',
  GRADUATE: 'Find your next opportunity',
  PROFESSIONAL: 'Grow in your career',
  INDEPENDENT: 'Follow your curiosity',
}
const icons = {
  SCHOOL: 'school',
  COLLEGE: 'college',
  GRADUATE: 'graduate',
  PROFESSIONAL: 'professional',
  INDEPENDENT: 'independent',
}
const numberOrNull = (value) => (value === '' ? null : Number(value))

function useDependentOptions(path) {
  const [state, setState] = useState({ loading: false, options: [], error: '' })
  const [retry, setRetry] = useState(0)
  useEffect(() => {
    const controller = new AbortController()
    setState({ loading: !!path, options: [], error: '' })
    if (path)
      api(path, { signal: controller.signal })
        .then((options) => setState({ loading: false, options, error: '' }))
        .catch((error) => {
          if (!controller.signal.aborted)
            setState({ loading: false, options: [], error: error.message })
        })
    return () => controller.abort()
  }, [path, retry])
  return { ...state, retry: () => setRetry((v) => v + 1) }
}

function InstitutionField({ details, change, type, error }) {
  const query = details.institution_name || ''
  const [search, setSearch] = useState('')
  useEffect(() => {
    const timer = setTimeout(() => setSearch(query.trim()), 300)
    return () => clearTimeout(timer)
  }, [query])
  const results = useDependentOptions(
    search.length >= 2 && !details.institution_id
      ? `/onboarding/institutions?type=${type}&q=${encodeURIComponent(search)}`
      : '',
  )
  return (
    <div>
      <Field
        label={type === 'SCHOOL' ? 'School name' : 'College / institution'}
        optional
        maxLength={200}
        value={query}
        placeholder="Start typing or enter your institution"
        error={error}
        hint="Can't find it? Enter the name and we'll save it with your profile."
        onChange={(e) =>
          change({ institution_name: e.target.value, institution_id: null })
        }
        autoComplete="organization"
      />
      {results.options.length > 0 && !details.institution_id && (
        <div
          className="mt-1.5 grid max-h-44 overflow-y-auto rounded-xl border border-slate-200 bg-white p-1 shadow-lg shadow-slate-900/5"
          aria-label="Matching institutions"
        >
          {results.options.map((item) => (
            <button
              type="button"
              key={item.id}
              className="rounded-lg px-3 py-2 text-left text-sm text-slate-800 transition-colors hover:bg-indigo-50 hover:text-brand-deep"
              onClick={() =>
                change({ institution_name: item.name, institution_id: item.id })
              }
            >
              {item.name}
            </button>
          ))}
        </div>
      )}
    </div>
  )
}

export default function LearnerStep({
  options,
  type,
  setType,
  details,
  change,
  errors,
}) {
  const degreeKey =
    type === 'GRADUATE' ? 'highest_degree_type_id' : 'degree_type_id'
  const degree = details[degreeKey]
  const courses = useDependentOptions(
    (type === 'COLLEGE' || type === 'GRADUATE') && degree
      ? `/onboarding/fields?degree_type_id=${degree}`
      : '',
  )
  const roles = useDependentOptions(
    type === 'PROFESSIONAL' && details.industry_id
      ? `/onboarding/job-roles?industry_id=${details.industry_id}`
      : '',
  )
  const field = (key, numeric = false) => ({
    value: details[key] ?? '',
    onChange: (e) =>
      change({
        [key]: numeric ? numberOrNull(e.target.value) : e.target.value,
      }),
    error: errors[`profile.details.${key}`],
    name: key,
  })
  const currentYear = new Date().getFullYear()
  const year = (key) => ({
    type: 'number',
    min: 1900,
    max: currentYear + 15,
    placeholder: String(currentYear),
    ...field(key, true),
  })
  return (
    <>
      <fieldset className="m-0 min-w-0 border-0 p-0">
        <legend className={`${labelClass} mb-3`}>
          Which best describes you?
        </legend>
        <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
          {options.learner_types.map((item, idx) => {
            const selected = type === item.code
            const isLast = idx === options.learner_types.length - 1
            return (
              <label
                key={item.id}
                className={`group relative flex min-h-[76px] cursor-pointer items-center gap-3 rounded-xl border p-3.5 transition-all has-[input:focus-visible]:ring-4 has-[input:focus-visible]:ring-brand/15 ${
                  isLast ? 'sm:col-span-2' : ''
                } ${
                  selected
                    ? 'border-brand bg-indigo-50/50 shadow-2xs ring-1 ring-brand/20'
                    : 'border-slate-200/90 bg-white hover:border-slate-300 hover:bg-slate-50/60'
                }`}
              >
                <input
                  type="radio"
                  name="learner_type"
                  className="pointer-events-none absolute size-px opacity-0"
                  value={item.code}
                  checked={selected}
                  onChange={() => {
                    setType(item.code)
                  }}
                />
                <span
                  className={`grid size-9 shrink-0 place-items-center rounded-lg transition-colors ${
                    selected
                      ? 'bg-brand text-white shadow-2xs'
                      : 'bg-slate-100 text-slate-600 group-hover:bg-slate-200/70'
                  }`}
                >
                  <Icon name={icons[item.code]} size={19} />
                </span>
                <span className="min-w-0">
                  <strong className="block text-sm font-semibold text-slate-800">
                    {item.name}
                  </strong>
                  <small className="mt-0.5 block text-xs leading-snug text-slate-500">
                    {descriptions[item.code]}
                  </small>
                </span>
                <span
                  className={`ml-auto grid size-4.5 shrink-0 place-items-center rounded-full border transition-colors ${
                    selected
                      ? 'border-brand bg-brand text-white'
                      : 'border-slate-300 bg-white'
                  }`}
                >
                  {selected && <Icon name="check" size={11} />}
                </span>
              </label>
            )
          })}
        </div>
      </fieldset>
      {errors['profile.learner_type_code'] && (
        <p className={errorClass}>{errors['profile.learner_type_code']}</p>
      )}
      <div className="grid gap-4 pt-1">
        <div className="border-b border-slate-200/80 pb-2.5 text-xs font-semibold tracking-wider text-slate-500 uppercase">
          {type === 'INDEPENDENT'
            ? 'A little about your learning'
            : type === 'PROFESSIONAL'
              ? 'Your professional background'
              : 'Your education'}
        </div>
        {type === 'SCHOOL' && (
          <>
            <SelectField
              label="Board of education"
              allowSearch
              searchPlaceholder="Search board name or abbreviation…"
              required
              options={options.education_boards.map((b) => ({
                ...b,
                name: b.short_name ? `${b.short_name} — ${b.name}` : b.name,
              }))}
              placeholder="Select your education board"
              {...field('education_board_id', true)}
            />
            <SelectField
              label="Class / grade"
              required
              options={options.school_classes}
              placeholder="Select your current class"
              {...field('school_class_id', true)}
            />
            {['CLASS_11', 'CLASS_12'].includes(
              options.school_classes.find(
                (c) => c.id === Number(details.school_class_id),
              )?.code,
            ) && (
              <SelectField
                label="Subject group"
                required
                allowSearch
                options={options.school_groups || []}
                placeholder="Select your subject group"
                {...field('school_group_id', true)}
              />
            )}
            <InstitutionField
              type="SCHOOL"
              details={details}
              change={change}
              error={errors['profile.details.institution_id']}
            />
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <Field
                label="Academic start year"
                optional
                {...year('academic_start_year')}
              />
              <Field
                label="Academic end year"
                optional
                {...year('academic_end_year')}
                min={details.academic_start_year || 1900}
              />
            </div>
          </>
        )}
        {(type === 'COLLEGE' || type === 'GRADUATE') && (
          <>
            <SelectField
              label={
                type === 'GRADUATE'
                  ? 'Highest completed degree'
                  : 'Degree level'
              }
              required
              options={options.degree_types}
              placeholder="Select your degree level"
              {...field(degreeKey, true)}
              onChange={(e) => {
                change({
                  [degreeKey]: numberOrNull(e.target.value),
                  field_of_study_id: null,
                })
              }}
            />
            {degree && (
              <>
                <SelectField
                  label="Course / field of study"
                  allowSearch
                  searchPlaceholder="Search courses, e.g. computer science"
                  hint="Can't find your course? Choose the Other option for your degree level."
                  required
                  disabled={courses.loading || !!courses.error}
                  options={courses.options}
                  placeholder={
                    courses.loading
                      ? 'Loading courses...'
                      : 'Select your course'
                  }
                  {...field('field_of_study_id', true)}
                />
                {courses.error && (
                  <p className="text-xs font-medium text-rose-600">
                    {courses.error}{' '}
                    <button
                      className={textButtonClass}
                      type="button"
                      onClick={courses.retry}
                    >
                      Retry courses
                    </button>
                  </p>
                )}
              </>
            )}
            <InstitutionField
              type="COLLEGE"
              details={details}
              change={change}
              error={errors['profile.details.institution_id']}
            />
            {type === 'COLLEGE' ? (
              <>
                <Field
                  label="Current year of study"
                  optional
                  type="number"
                  min={1}
                  max={10}
                  placeholder="e.g. 2"
                  {...field('current_year', true)}
                />
                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                  <Field label="Start year" optional {...year('start_year')} />
                  <Field
                    label="Expected graduation year"
                    optional
                    {...year('expected_end_year')}
                    min={details.start_year || 1900}
                  />
                </div>
              </>
            ) : (
              <Field
                label="Graduation year"
                optional
                {...year('graduation_year')}
                max={currentYear}
              />
            )}
          </>
        )}
        {type === 'PROFESSIONAL' && (
          <>
            <SelectField
              label="Industry"
              allowSearch
              optional
              options={options.industries}
              placeholder="Select your industry"
              {...field('industry_id', true)}
              onChange={(e) =>
                change({
                  industry_id: numberOrNull(e.target.value),
                  job_role_id: null,
                })
              }
            />
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <SelectField
                label="Job role"
                allowSearch
                optional
                disabled={
                  !details.industry_id || roles.loading || !!roles.error
                }
                options={roles.options}
                placeholder={
                  roles.loading ? 'Loading roles...' : 'Select a role'
                }
                {...field('job_role_id', true)}
              />
              <SelectField
                label="Experience"
                optional
                options={options.experience_ranges}
                placeholder="Select your experience"
                {...field('experience_range_id', true)}
              />
            </div>
            {roles.error && (
              <p className="text-xs font-medium text-rose-600">
                {roles.error}{' '}
                <button
                  className={textButtonClass}
                  type="button"
                  onClick={roles.retry}
                >
                  Retry roles
                </button>
              </p>
            )}
            <Field
              label="Organization"
              optional
              maxLength={200}
              autoComplete="organization"
              placeholder="Where do you work?"
              {...field('organization_name')}
            />
            <Field
              label="Job title"
              optional
              maxLength={150}
              autoComplete="organization-title"
              placeholder="e.g. Software engineer"
              {...field('job_title')}
            />
          </>
        )}
        {type === 'INDEPENDENT' && (
          <div className="flex min-w-0 flex-col gap-1.5">
            <label className={labelClass} htmlFor="learning-purpose">
              What would you like to learn?
              <span className={optionalBadgeClass}>Optional</span>
            </label>
            <textarea
              id="learning-purpose"
              name="learning_purpose"
              rows={4}
              maxLength={300}
              className={`${inputBaseClass} h-auto min-h-[108px] resize-y py-3 leading-relaxed ${
                errors['profile.details.learning_purpose']
                  ? inputErrorClass
                  : inputNormalClass
              }`}
              placeholder="Tell us what you're curious about, or what you'd like to achieve."
              value={details.learning_purpose || ''}
              onChange={(e) => change({ learning_purpose: e.target.value })}
              aria-invalid={!!errors['profile.details.learning_purpose']}
            />
            <span className={hintClass}>
              {(details.learning_purpose || '').length}/300 characters
            </span>
            {errors['profile.details.learning_purpose'] && (
              <span className={errorClass}>
                {errors['profile.details.learning_purpose']}
              </span>
            )}
          </div>
        )}
      </div>
    </>
  )
}
