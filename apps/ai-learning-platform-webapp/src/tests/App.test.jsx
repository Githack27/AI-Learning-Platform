import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import { render, screen, waitFor, cleanup, fireEvent, within } from '@testing-library/react'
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
  window.history.replaceState(null, '', '/')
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
  await enterAccount(user, confirm)
}
async function enterAccount(user, confirm = 'a memorable learning passphrase') {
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

const teacherSession = {
  ...session,
  user: { ...session.user, id: 'teacher-1', role_code: 'TEACHER' },
  profile: {
    details: {
      board: 'Central Board of Secondary Education',
      board_code: 'CBSE',
      institution: 'Example School',
      subject: 'Mathematics',
    },
  },
  subjects: [],
}

test('the teacher registration URL requires a board and subject and skips subject interests', async () => {
  window.history.replaceState(null, '', '/register/teacher')
  const user = userEvent.setup()
  render(<App />)
  expect((await screen.findByRole('link', { name: 'Sign in' })).getAttribute('href')).toBe('/')
  await enterAccount(user)
  await screen.findByRole('heading', { name: 'Tell us what you teach' })
  await user.click(screen.getByRole('button', { name: 'Continue' }))
  expect(screen.getByRole('heading', { name: 'Tell us what you teach' })).toBeTruthy()
  await selectOption(user, 'Board of education', /Central Board/)
  await selectOption(user, 'Subject you teach', 'Mathematics')
  await user.type(screen.getByLabelText(/Institute/), 'Example School')
  await user.click(screen.getByRole('button', { name: 'Continue' }))
  await screen.findByRole('heading', { name: 'Set your preferences' })
  expect(screen.queryByRole('combobox', { name: /Subjects and interests/ })).toBeNull()

  api.mockImplementation(async (path) => path === '/auth/me' ? teacherSession : {})
  await user.click(screen.getByRole('button', { name: 'Create my account' }))
  await screen.findByRole('heading', { name: 'Teaching workspace' })
  const [, { body }] = api.mock.calls.find(([path]) => path === '/auth/register/teacher')
  expect(body.profile).toEqual({
    details: { education_board_id: 1, subject_id: 1, institution_name: 'Example School' },
  })
  expect(body.preferences).not.toHaveProperty('subjects')
  expect(window.location.pathname).toBe('/')
})

test('the teacher workspace saves task drafts to the API and keeps timetable lessons between views', async () => {
  const tasks = []
  const submission = { student_id: 'student-1', username: 'sam', student: 'Sam', answer: '3/4' }
  api.mockImplementation(async (path, request) => {
    if (path === '/auth/me') return teacherSession
    if (path === '/onboarding/options') return options
    if (path === '/teachers/tasks' && request.method === 'POST') tasks.push({ ...request.body, owned: true, version: 1 })
    if (path.endsWith('/publish')) {
      expect(request.body).toEqual({ version: 1, institute: 'Example School' })
      tasks[0] = { ...tasks[0], published_at: '2026-12-07T00:00:00Z', submissions: 1 }
    }
    if (path.includes('/submissions?')) return { items: [{ ...submission }] }
    if (path.endsWith('/submissions/student-1')) {
      Object.assign(submission, request.body, { reviewed_at: '2026-12-07T12:00:00Z' })
    }
    if (path.startsWith('/teachers/tasks?')) return { items: [...tasks] }
    return []
  })
  const user = userEvent.setup()
  render(<App />)

  const tiles = within(await screen.findByRole('region', { name: 'Workspace tiles' }))
  expect(tiles.getAllByRole('button').map((button) => button.textContent)).toEqual([
    'Syllabus', 'Tasks', 'Exam', 'Assessments', 'Notes', 'Meetings', 'Announcements', 'Time Table', 'Profile',
  ])
  expect(screen.getByRole('button', { name: /Personal Assistant/ })).toBeTruthy()
  await user.click(screen.getByRole('button', { name: 'Pages' }))
  const menu = within(screen.getByRole('menu', { name: 'Pages menu' }))
  expect(menu.queryByRole('menuitemradio', { name: 'Quiz' })).toBeNull()
  await user.click(menu.getByRole('menuitemradio', { name: 'Tasks' }))
  await user.click(screen.getByRole('button', { name: 'New task' }))
  await user.type(screen.getByLabelText('Title'), 'Revisit fractions')
  await user.type(screen.getByLabelText('Instructions and questions'), 'Compare two equivalent fractions.')
  const maximum = screen.getByLabelText('Maximum marks')
  expect(maximum.value).toBe('100')
  await user.clear(maximum)
  await user.type(maximum, '20')
  await user.click(screen.getByRole('button', { name: 'Save draft' }))
  expect(await screen.findByRole('heading', { name: 'Revisit fractions' })).toBeTruthy()
  expect(tasks[0].title).toBe('Revisit fractions')
  expect(tasks[0].max_marks).toBe(20)
  await user.click(screen.getByRole('button', { name: 'Publish to all standards at Example School' }))
  await user.click(await screen.findByRole('button', { name: 'Submissions (1)' }))
  const score = await screen.findByLabelText('Score out of 20')
  await user.type(score, '21')
  await user.click(screen.getByRole('button', { name: 'Send review' }))
  expect(score.validity.rangeOverflow).toBe(true)
  expect(submission.reviewed_at).toBeUndefined()
  await user.clear(score)
  await user.type(score, '0')
  await user.click(screen.getByRole('button', { name: 'Send review' }))
  expect(await screen.findByText('0/20')).toBeTruthy()
  expect(submission.feedback).toBeNull()

  await user.click(screen.getByRole('button', { name: 'Back to Home' }))
  await user.click(screen.getByRole('button', { name: 'Time Table' }))
  await user.click(screen.getByRole('button', { name: 'Add lesson' }))
  expect(screen.getByLabelText('Lesson').value).toBe('Mathematics')
  await user.type(screen.getByLabelText('Class'), 'Class 6')
  fireEvent.change(screen.getByLabelText('Start time'), { target: { value: '10:00' } })
  fireEvent.change(screen.getByLabelText('End time'), { target: { value: '11:00' } })
  await user.click(screen.getByRole('button', { name: 'Save lesson' }))
  expect(within(screen.getByRole('heading', { name: 'Monday' }).parentElement).getByText('Class 6 · 10:00–11:00')).toBeTruthy()

  await user.click(screen.getByRole('button', { name: 'Back to Home' }))
  await user.click(screen.getByRole('button', { name: 'Tasks' }))
  expect(await screen.findByRole('heading', { name: 'Revisit fractions' })).toBeTruthy()
  expect(api.mock.calls.some(([path]) => path.startsWith('/tasks'))).toBe(false)
})

test('students can open a teacher-supplied meeting link from their dashboard', async () => {
  api.mockImplementation(async (path) => path === '/auth/me' ? session : [])
  const user = userEvent.setup()
  const open = vi.spyOn(window, 'open').mockImplementation(() => null)
  try {
    render(<App />)
    const tiles = within(await screen.findByRole('region', { name: 'Workspace tiles' }))
    expect(tiles.queryByRole('button', { name: 'Time Table' })).toBeNull()
    await user.click(tiles.getByRole('button', { name: 'Meetings' }))
    const link = screen.getByLabelText('Meeting link from your teacher')
    await user.type(link, 'http://example.test/room')
    await user.click(screen.getByRole('button', { name: 'Join meeting' }))
    expect(screen.getByText('Enter a valid HTTPS meeting link.')).toBeTruthy()
    expect(open).not.toHaveBeenCalled()
    await user.clear(link)
    await user.type(link, 'https://example.test/room')
    await user.click(screen.getByRole('button', { name: 'Join meeting' }))
    expect(open).toHaveBeenCalledWith('https://example.test/room', '_blank', 'noopener,noreferrer')
  } finally {
    open.mockRestore()
  }
})

test('teacher and tutor cards share status counts, submission filters and review updates', async () => {
  const teacher = { id: 'test-task', source: 'teacher', title: 'Compare fractions', teacher: 'A. Rao', subject: 'Mathematics', status: 'ready', maxMarks: 20 }
  const tutor = { id: 'tutor-task', source: 'tutor', title: 'Identify sets', subject: 'Mathematics', status: 'submitted', score: 20 }
  const details = { id: teacher.id, instructions: 'Which fraction is larger?', teacher: teacher.teacher, max_marks: 20 }
  api.mockImplementation(async (path, request) => {
    if (path === '/auth/me') return session
    if (path.startsWith('/tasks?')) {
      const { searchParams } = new URL(path, 'http://localhost')
      const status = searchParams.get('status')
      const items = [teacher, tutor].filter(t => !status || t.status === status)
      return { items: items.map(t => ({ ...t })), total: items.length,
        stats: { total: 2, ready: Number(teacher.status === 'ready'), completed: 1 + Number(teacher.status === 'submitted') },
        performanceBySubject: [{ subject: 'Mathematics' }] }
    }
    if (path === '/class-tasks/test-task') return { ...details }
    if (path === '/tasks/tutor-task/open') return {
      ...tutor, questions: [], answers: [], dueAt: '2026-12-07T12:00:00Z', submittedAt: '2026-12-07T11:00:00Z',
    }
    if (path === '/class-tasks/test-task/answer') {
      details.answer = request.body.answer
      details.submitted_at = '2026-12-07T10:00:00Z'
      Object.assign(teacher, { status: 'submitted', submittedAt: details.submitted_at })
      return { submitted_at: details.submitted_at }
    }
    return []
  })
  const user = userEvent.setup()
  render(<App />)
  const tiles = within(await screen.findByRole('region', { name: 'Workspace tiles' }))
  await user.click(tiles.getByRole('button', { name: 'Tasks' }))
  await screen.findByRole('tab', { name: 'All 2' })
  const deck = within(screen.getByLabelText('Assigned task deck'))
  expect(deck.getByRole('button', { name: /Identify sets/ })).toBeTruthy()
  expect(deck.getByRole('button', { name: /Compare fractions.*A\. Rao/ })).toBeTruthy()
  await user.click(screen.getByRole('tab', { name: 'Assigned 1' }))
  await user.click(await screen.findByRole('button', { name: /Compare fractions/ }))
  const assignments = within(await screen.findByRole('region', { name: 'Assignment from your teacher' }))
  await user.type(await assignments.findByLabelText('Your answer'), 'Three quarters.')
  await user.click(assignments.getByRole('button', { name: 'Submit final answer' }))
  expect((await screen.findByRole('tab', { name: 'Submitted 2' })).getAttribute('aria-selected')).toBe('true')
  expect(screen.getByRole('tab', { name: 'Assigned 0' })).toBeTruthy()
  await screen.findByText('Awaiting teacher review.')
  expect(screen.queryByRole('button', { name: 'Submit final answer' })).toBeNull()
  details.reviewed_at = '2026-12-07T12:00:00Z'
  details.score = 18
  details.feedback = null
  Object.assign(teacher, { reviewedAt: details.reviewed_at, score: details.score })
  await user.click(screen.getByRole('button', { name: 'Refresh tasks' }))
  expect(await screen.findByRole('button', { name: /Reviewed.*Compare fractions.*18\/20/ })).toBeTruthy()
  expect(await screen.findByText('Teacher review · 18/20')).toBeTruthy()
  expect(api.mock.calls.some(([path]) => path === '/tasks/test-task/open')).toBe(false)
  await user.click(screen.getByRole('button', { name: /Identify sets/ }))
  expect(await screen.findByRole('button', { name: 'Ask tutor to review my answers' })).toBeTruthy()
  expect(screen.queryByRole('region', { name: 'Assignment from your teacher' })).toBeNull()
})
