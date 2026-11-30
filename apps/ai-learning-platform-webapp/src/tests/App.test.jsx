import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import { render, screen, waitFor, cleanup } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import App from '../App.jsx'
import { api } from '../lib/api.js'

vi.mock('../lib/api.js', () => ({ api: vi.fn() }))
const options = {
  learner_types: [
    { id: 1, code: 'SCHOOL', name: 'School student' },
    { id: 2, code: 'COLLEGE', name: 'College student' },
    { id: 3, code: 'GRADUATE', name: 'Graduate' },
    { id: 4, code: 'PROFESSIONAL', name: 'Working professional' },
    { id: 5, code: 'INDEPENDENT', name: 'Independent learner' },
  ],
  education_boards: [
    { id: 1, name: 'Central Board of Secondary Education', short_name: 'CBSE' },
  ],
  school_classes: [{ id: 1, name: 'Class 10' }],
  degree_types: [
    { id: 1, code: 'UG', name: 'Undergraduate degree' },
    { id: 2, code: 'PG', name: 'Postgraduate degree' },
  ],
  languages: [
    { id: 1, name: 'English' },
    { id: 2, name: 'Tamil' },
  ],
  learning_goals: [{ id: 1, name: 'Skill development' }],
  subjects: [{ id: 1, name: 'Mathematics' }],
  industries: [{ id: 1, name: 'Technology' }],
  experience_ranges: [{ id: 1, label: 'Fresher' }],
}
const session = {
  user: {
    first_name: 'Ananya',
    last_name: 'Rao',
    username: 'ananya',
    email: 'ananya@example.test',
  },
  profile: { learner_type_name: 'Independent learner' },
  preferences: { language: 'Tamil' },
  goals: [{ name: 'Skill development' }],
  subjects: [{ name: 'Mathematics', interest_level: 4 }],
}
beforeEach(() => {
  api.mockReset()
  api.mockImplementation(async (path) => {
    if (path === '/onboarding/options') return options
    if (path === '/auth/me')
      throw Object.assign(new Error('Please sign in.'), { status: 401 })
    if (path === '/onboarding/fields?degree_type_id=1')
      return [{ id: 10, name: 'B.Sc. — Mathematics' }]
    if (path === '/onboarding/fields?degree_type_id=2')
      return [{ id: 20, name: 'M.Sc. — Mathematics' }]
    if (path === '/onboarding/job-roles?industry_id=1')
      return [{ id: 1, name: 'Developer' }]
    return []
  })
})
afterEach(cleanup)
async function accountStep(user, confirm = 'a memorable learning passphrase') {
  const registerTab = await screen.findByRole('button', {
    name: 'Create account',
  })
  await user.click(registerTab)
  await screen.findByLabelText('First name')
  await user.type(screen.getByLabelText('First name'), 'Ananya')
  await user.type(screen.getByLabelText('Username'), 'ananya')
  await user.type(screen.getByLabelText('Email address'), 'ananya@example.test')
  await user.type(
    screen.getByLabelText('Password'),
    'a memorable learning passphrase',
  )
  await user.type(screen.getByLabelText('Confirm password'), confirm)
  await user.click(screen.getByRole('button', { name: 'Continue' }))
}
async function selectOption(user, label, option) {
  const trigger = screen.getByRole('combobox', { name: label })
  await waitFor(() => expect(trigger.disabled).toBe(false))
  await user.click(trigger)
  await user.click(await screen.findByRole('option', { name: option }))
}
test('three-step registration preserves details on back, saves interests and excludes confirm password', async () => {
  const user = userEvent.setup()
  render(<App />)
  await accountStep(user)
  await user.click(screen.getByRole('radio', { name: /Independent learner/ }))
  await user.type(
    screen.getByLabelText(/What would you like to learn/),
    'Explore mathematics',
  )
  await user.click(screen.getByRole('button', { name: 'Continue' }))
  await screen.findByText('Learning, your way.')
  await user.click(screen.getByRole('button', { name: 'Back' }))
  expect(screen.getByLabelText(/What would you like to learn/).value).toBe(
    'Explore mathematics',
  )
  await user.click(screen.getByRole('button', { name: 'Continue' }))
  await selectOption(user, /Preferred language/, 'Tamil')
  await selectOption(user, 'Date format', /Year first/)
  await selectOption(user, /Learning goals/, 'Skill development')
  await user.click(screen.getByRole('button', { name: 'Done' }))
  await selectOption(user, /Subjects and interests/, 'Mathematics')
  await user.click(screen.getByRole('button', { name: 'Done' }))
  // Use the accessible range control to set a deliberate interest value.
  const range = screen.getByRole('slider', { name: 'Mathematics' })
  await user.click(range)
  api.mockImplementation(async (path) =>
    path === '/auth/me' ? session : { user: session.user },
  )
  await user.click(screen.getByRole('button', { name: 'Create my account' }))
  await screen.findByRole('region', { name: 'Section 1' })
  expect(screen.getByRole('region', { name: 'Section 2' })).toBeTruthy()
  expect(
    screen.getByRole('separator', { name: 'Resize sections' }),
  ).toBeTruthy()
  expect(
    screen.getByRole('button', { name: /Personal Assistant/ }),
  ).toBeTruthy()
  expect(screen.getByRole('button', { name: 'Pages' })).toBeTruthy()
  expect(
    screen.getByRole('heading', { name: 'Good morning Ananya Rao' }),
  ).toBeTruthy()
  const [, request] = api.mock.calls.find(([path]) => path === '/auth/register')
  expect(request.body.profile).toEqual({
    learner_type_code: 'INDEPENDENT',
    details: { learning_purpose: 'Explore mathematics' },
  })
  expect(request.body.preferences.date_format).toBe('YYYY-MM-DD')
  expect(request.body.preferences.preferred_language_id).toBe(2)
  expect(request.body.preferences.goal_ids).toEqual([1])
  expect(request.body.preferences.subjects[0].subject_id).toBe(1)
  expect(request.body.account).not.toHaveProperty('confirm_password')
})
test('password mismatch prevents moving past account details', async () => {
  const user = userEvent.setup()
  render(<App />)
  await accountStep(user, 'a different learning passphrase')
  expect(await screen.findByText('Your passwords do not match.')).toBeTruthy()
  expect(screen.queryByRole('radio', { name: /School student/ })).toBeNull()
})
test('changing degree clears a stale course and shows only courses from the new degree', async () => {
  const user = userEvent.setup()
  render(<App />)
  await accountStep(user)
  await user.click(screen.getByRole('radio', { name: /College student/ }))
  await selectOption(user, 'Degree level', 'Undergraduate degree')
  await selectOption(user, 'Course / field of study', 'B.Sc. — Mathematics')
  await selectOption(user, 'Degree level', 'Postgraduate degree')
  await user.click(
    screen.getByRole('combobox', { name: 'Course / field of study' }),
  )
  await screen.findByRole('option', { name: 'M.Sc. — Mathematics' })
  expect(
    screen.queryByRole('option', { name: 'B.Sc. — Mathematics' }),
  ).toBeNull()
  expect(
    screen.getByRole('combobox', { name: 'Course / field of study' })
      .textContent,
  ).toBe('Select your course')
})
test('sign-in is the default first tab, reports credential errors, accepts remember-me, and signs out', async () => {
  const user = userEvent.setup()
  render(<App />)
  await screen.findByLabelText('Email or username')
  expect(screen.queryByText(/New to the journey\?/)).toBeNull()
  expect(screen.queryByText(/Already part of the journey\?/)).toBeNull()
  const tabButtons = Array.from(
    document.querySelectorAll('[aria-label="Account access"] button'),
  ).map((b) => b.textContent)
  expect(tabButtons).toEqual(['Sign in', 'Create account'])
  await user.type(screen.getByLabelText('Email or username'), 'ananya')
  await user.type(
    screen.getByLabelText('Password'),
    'a memorable learning passphrase',
  )
  api.mockRejectedValueOnce(
    Object.assign(
      new Error('The email or username and password do not match.'),
      { status: 401 },
    ),
  )
  await user.click(screen.getAllByRole('button', { name: 'Sign in' }).at(-1))
  await screen.findByRole('alert')
  await user.click(screen.getByLabelText('Keep me signed in for 30 days'))
  api.mockImplementation(async (path) => (path === '/auth/me' ? session : {}))
  await user.click(screen.getAllByRole('button', { name: 'Sign in' }).at(-1))
  await screen.findByRole('region', { name: 'Section 1' })
  expect(screen.getByRole('region', { name: 'Section 2' })).toBeTruthy()
  expect(
    screen.getByRole('button', { name: /Personal Assistant/ }),
  ).toBeTruthy()
  expect(screen.getByRole('button', { name: 'Pages' })).toBeTruthy()
  expect(
    screen.getByRole('heading', { name: 'Good morning Ananya Rao' }),
  ).toBeTruthy()
  expect(
    api.mock.calls.filter(([path]) => path === '/auth/login').at(-1)[1].body
      .remember,
  ).toBe(true)
  await user.click(screen.getByRole('button', { name: 'Sign out' }))
  await screen.findByLabelText('Email or username')
  expect(api.mock.calls.some(([path]) => path === '/auth/logout')).toBe(true)
})
