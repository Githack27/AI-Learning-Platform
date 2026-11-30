import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import { cleanup, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import LearningWorkspace from '../components/workspace/LearningWorkspace.jsx'
import { api } from '../lib/api.js'
vi.mock('../lib/api.js', () => ({ api: vi.fn() }))
afterEach(cleanup)
const criteria = {
  country: 'IN',
  boardCode: 'CBSE',
  board: 'Central Board of Secondary Education',
  grade: '11',
  educationLevel: 'SCHOOL',
  academicYear: '2026-27',
  language: 'English',
  subject: '',
  resourceTypes: ['SYLLABUS', 'TEXTBOOK'],
}
const options = {
  education_boards: [
    {
      id: 1,
      code: 'CBSE',
      name: 'Central Board of Secondary Education',
      short_name: 'CBSE',
    },
    {
      id: 2,
      code: 'TN_STATE',
      name: 'Tamil Nadu State Board',
      short_name: 'Tamil Nadu',
    },
  ],
  school_classes: [{ id: 1, code: 'CLASS_11', name: 'Class 11' }],
  languages: [{ id: 1, name: 'English' }],
}
const resources = [
  {
    id: 'syllabus',
    title: 'Physics — CBSE Class 11 syllabus',
    resource_type: 'SYLLABUS',
    external_url: 'https://cbseacademic.nic.in/physics.pdf',
    academic_year: '2026-27',
    grade: '11',
    publisher: 'CBSE',
    is_portal: false,
  },
  {
    id: 'textbook',
    title: 'Chemistry Part I — NCERT Class 11',
    resource_type: 'TEXTBOOK',
    external_url: 'https://ncert.nic.in/textbook.php?kech1=0-7',
    academic_year: 'ANY',
    grade: '11',
    publisher: 'NCERT',
    is_portal: false,
  },
]
beforeEach(() => {
  api.mockReset()
  api.mockImplementation(async (path) => {
    if (path === '/syllabus/context')
      return { criteria, isAdmin: false, discoveryAvailable: false }
    if (path === '/onboarding/options') return options
    if (path.startsWith('/syllabus/resources?')) return { resources, criteria }
    if (path === '/knowledge/library') return []
    throw new Error('Unexpected request ' + path)
  })
})
test('opens syllabus in the same workspace, prefills profile filters, displays resources and navigates Home', async () => {
  const user = userEvent.setup()
  render(
    <LearningWorkspace
      user={{ first_name: 'Ananya', last_name: 'Rao' }}
      onSignOut={vi.fn()}
    />,
  )
  await user.type(
    screen.getByRole('textbox', { name: 'Message assistant' }),
    'Keep this draft',
  )
  await user.click(screen.getByRole('button', { name: 'Syllabus' }))
  await screen.findByRole('heading', {
    name: 'A clearer path through your studies.',
  })
  expect(
    screen.getByRole('combobox', { name: 'Class / grade' }).textContent,
  ).toContain('Class 11')
  expect(screen.getByLabelText('Academic year').value).toBe('2026-27')
  // Both reviewed resources have the same action label and crisp SVG arrow icon.
  await screen.findByText('Physics — CBSE Class 11 syllabus')
  const resourceLinks = screen.getAllByRole('link', { name: 'Open resource' })
  expect(resourceLinks).toHaveLength(2)
  expect(resourceLinks[0].querySelector('svg')).toBeTruthy()
  expect(
    screen.getByRole('button', { name: 'Find more materials' }).disabled,
  ).toBe(true)
  await user.click(screen.getByRole('tab', { name: 'Textbooks' }))
  expect(screen.queryByText('Physics — CBSE Class 11 syllabus')).toBeNull()
  expect(screen.getByText('Chemistry Part I — NCERT Class 11')).toBeTruthy()
  expect(screen.getByRole('textbox', { name: 'Message assistant' }).value).toBe(
    'Keep this draft',
  )
  await user.click(screen.getByRole('button', { name: 'Back to Home' }))
  expect(
    screen.getByRole('heading', { name: 'Good morning Ananya Rao' }),
  ).toBeTruthy()
})
test('lets learners explore another board without changing their profile', async () => {
  const user = userEvent.setup()
  render(<LearningWorkspace user={{ first_name: 'Ananya' }} />)
  await user.click(screen.getByRole('button', { name: 'Syllabus' }))
  await screen.findByRole('combobox', { name: 'Education board' })
  await user.click(screen.getByRole('combobox', { name: 'Education board' }))
  await user.type(
    screen.getByRole('searchbox', { name: 'Search Education board' }),
    'Tamil',
  )
  await user.click(screen.getByRole('option', { name: /Tamil Nadu/ }))
  await waitFor(() =>
    expect(
      api.mock.calls.some(
        ([path]) =>
          path.includes('/syllabus/resources?') &&
          path.includes('boardCode=TN_STATE'),
      ),
    ).toBe(true),
  )
  await user.click(screen.getByRole('button', { name: 'Use my profile' }))
  expect(
    screen.getByRole('combobox', { name: 'Education board' }).textContent,
  ).toContain('CBSE')
  expect(api.mock.calls.some(([, request]) => request?.method === 'POST')).toBe(
    false,
  )
})
test('resolves a missing shared catalogue once and opens verified chapters and complete books directly', async () => {
  const fallback = api.getMockImplementation()
  let resolved = false
  api.mockImplementation(async (path, request) => {
    if (path.startsWith('/syllabus/resources?'))
      return {
        criteria,
        resources: resolved
          ? [
              {
                ...resources[1],
                external_url: 'https://ncert.nic.in/textbook/pdf/kech101.pdf',
                metadata: {
                  resolver: 'NCERT',
                  downloadUrl: 'https://ncert.nic.in/textbook/pdf/kech1dd.zip',
                  chapters: [
                    {
                      number: 1,
                      title: 'Chapter 1',
                      url: 'https://ncert.nic.in/textbook/pdf/kech101.pdf',
                    },
                    {
                      number: 2,
                      title: 'Chapter 2',
                      url: 'https://ncert.nic.in/textbook/pdf/kech102.pdf',
                    },
                  ],
                },
              },
            ]
          : resources,
        textbookCatalog: {
          key: 'cbse-11-en',
          supported: true,
          status: resolved ? 'READY' : 'MISSING',
          resourceCount: resolved ? 1 : 0,
          checkedAt: resolved ? '2026-11-30T00:00:00Z' : null,
        },
      }
    if (path === '/syllabus/textbooks/resolve') {
      resolved = true
      return {
        id: 'shared-job',
        status: 'READY',
        reused: true,
        message: 'Using the shared textbook catalogue.',
      }
    }
    return fallback(path, request)
  })
  const user = userEvent.setup()
  render(<LearningWorkspace user={{ first_name: 'Ananya' }} />)
  await user.click(screen.getByRole('button', { name: 'Syllabus' }))
  const first = await screen.findByRole('link', { name: 'Open first chapter' })
  expect(first.getAttribute('href')).toBe(
    'https://ncert.nic.in/textbook/pdf/kech101.pdf',
  )
  expect(
    screen
      .getByRole('link', { name: 'Download complete book (ZIP)' })
      .getAttribute('href'),
  ).toContain('kech1dd.zip')
  await user.click(screen.getByText('Read chapters (2)'))
  expect(
    screen.getByRole('link', { name: 'Chapter 2' }).getAttribute('href'),
  ).toContain('kech102.pdf')
  await waitFor(() =>
    expect(
      api.mock.calls.filter(([path]) => path === '/syllabus/textbooks/resolve'),
    ).toHaveLength(1),
  )
})
test('a fresh shared textbook catalogue does not trigger another publisher resolution', async () => {
  const fallback = api.getMockImplementation()
  api.mockImplementation(async (path, request) =>
    path.startsWith('/syllabus/resources?')
      ? {
          resources,
          criteria,
          textbookCatalog: {
            key: 'ready-shared',
            supported: true,
            status: 'READY',
            resourceCount: 2,
            checkedAt: '2026-11-30T00:00:00Z',
            stale: false,
          },
        }
      : fallback(path, request),
  )
  const user = userEvent.setup()
  render(<LearningWorkspace user={{ first_name: 'Another learner' }} />)
  await user.click(screen.getByRole('button', { name: 'Syllabus' }))
  await screen.findByText('Physics — CBSE Class 11 syllabus')
  expect(
    api.mock.calls.some(([path]) => path === '/syllabus/textbooks/resolve'),
  ).toBe(false)
})
