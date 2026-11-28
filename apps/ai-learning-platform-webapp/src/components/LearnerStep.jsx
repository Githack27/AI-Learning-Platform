import { useEffect, useState } from 'react'
import { api } from '../api.js'
import { Field, Icon, SelectField } from './Field.jsx'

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
        <div className="institution-results" aria-label="Matching institutions">
          {results.options.map((item) => (
            <button
              type="button"
              key={item.id}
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
  const [filter, setFilter] = useState('')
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
      <fieldset className="category-fieldset">
        <legend>Which best describes you?</legend>
        <div className="learner-types">
          {options.learner_types.map((item) => (
            <label
              key={item.id}
              className={`learner-card ${type === item.code ? 'selected' : ''}`}
            >
              <input
                type="radio"
                name="learner_type"
                value={item.code}
                checked={type === item.code}
                onChange={() => {
                  setType(item.code)
                  setFilter('')
                }}
              />
              <span className="learner-icon">
                <Icon name={icons[item.code]} />
              </span>
              <span>
                <strong>{item.name}</strong>
                <small>{descriptions[item.code]}</small>
              </span>
              <span className="radio-indicator">
                {type === item.code && <Icon name="check" size={12} />}
              </span>
            </label>
          ))}
        </div>
      </fieldset>
      {errors['profile.learner_type_code'] && (
        <p className="field-error">{errors['profile.learner_type_code']}</p>
      )}
      <div className="profile-details">
        <div className="section-label">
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
            <InstitutionField
              type="SCHOOL"
              details={details}
              change={change}
              error={errors['profile.details.institution_id']}
            />
            <div className="form-grid">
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
                setFilter('')
              }}
            />
            {degree && (
              <>
                <Field
                  label="Find your course"
                  type="search"
                  value={filter}
                  onChange={(e) => setFilter(e.target.value)}
                  placeholder="Search courses, e.g. computer science"
                />
                <SelectField
                  label="Course / field of study"
                  required
                  disabled={courses.loading || !!courses.error}
                  options={courses.options.filter(
                    (c) =>
                      c.id === details.field_of_study_id ||
                      c.name.toLowerCase().includes(filter.toLowerCase()),
                  )}
                  placeholder={
                    courses.loading
                      ? 'Loading courses...'
                      : 'Select your course'
                  }
                  {...field('field_of_study_id', true)}
                />
                {courses.error && (
                  <p className="inline-error">
                    {courses.error}{' '}
                    <button
                      className="text-button"
                      type="button"
                      onClick={courses.retry}
                    >
                      Retry courses
                    </button>
                  </p>
                )}
                {!courses.loading &&
                  !courses.error &&
                  filter &&
                  !courses.options.some((c) =>
                    c.name.toLowerCase().includes(filter.toLowerCase()),
                  ) && (
                    <p className="field-hint">
                      No matching courses. Clear the search and select the
                      “Other” option for your degree level.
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
                <div className="form-grid">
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
            <div className="form-grid">
              <SelectField
                label="Job role"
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
              <p className="inline-error">
                {roles.error}{' '}
                <button
                  className="text-button"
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
          <div className="field">
            <label htmlFor="learning-purpose">
              What would you like to learn?
              <span className="optional">Optional</span>
            </label>
            <textarea
              id="learning-purpose"
              name="learning_purpose"
              rows={4}
              maxLength={300}
              placeholder="Tell us what you're curious about, or what you'd like to achieve."
              value={details.learning_purpose || ''}
              onChange={(e) => change({ learning_purpose: e.target.value })}
              aria-invalid={!!errors['profile.details.learning_purpose']}
            />
            <span className="field-hint">
              {(details.learning_purpose || '').length}/300 characters
            </span>
            {errors['profile.details.learning_purpose'] && (
              <span className="field-error">
                {errors['profile.details.learning_purpose']}
              </span>
            )}
          </div>
        )}
      </div>
    </>
  )
}
