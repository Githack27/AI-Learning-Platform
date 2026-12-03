import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import { cleanup, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import NotesPage from '../components/pages/notes/NotesPage.jsx'
import { api } from '../lib/api.js'

vi.mock('../lib/api.js', () => ({ api: vi.fn() }))
vi.mock('../components/chat/markdown/MarkdownResponse.jsx', () => ({
  default: ({ content }) => <div>{content}</div>,
}))

let savedItems

beforeEach(() => {
  localStorage.clear()
  savedItems = []
  api.mockReset().mockImplementation(async (path, options = {}) => {
    if (path === '/notes') return { items: savedItems }
    if (path.startsWith('/notes/') && options.method === 'PUT') {
      const id = path.split('/').at(-1)
      const record = {
        id,
        title: options.body.title,
        topic: options.body.topic,
        content: options.body.content,
        format: options.body.format,
        revision: 'rev-1',
        excerpt: options.body.content.slice(0, 80),
        updatedAt: '2026-12-03T10:30:00Z',
      }
      savedItems = [record, ...savedItems.filter((item) => item.id !== id)]
      return record
    }
    if (path.startsWith('/notes/') && options.method === 'DELETE') {
      const id = path.split('/').at(-1)
      savedItems = savedItems.filter((item) => item.id !== id)
      return {}
    }
    if (path.startsWith('/notes/')) {
      const id = path.split('/').at(-1)
      return savedItems.find((item) => item.id === id)
    }
    return {}
  })
})

afterEach(cleanup)

test('places compact .txt/.md format toggle in footer, supports Markdown Write/Preview, and saves notes', async () => {
  const user = userEvent.setup()
  const onContextChange = vi.fn()
  render(<NotesPage userId="user-1" onContextChange={onContextChange} />)

  const editor = await screen.findByRole('region', { name: 'Notepad editor' })
  const footer = editor.querySelector('footer')
  expect(footer).toBeTruthy()

  const formatGroup = within(footer).getByRole('group', {
    name: 'Note format',
  })
  const txtBtn = within(formatGroup).getByRole('button', {
    name: 'Plain text (.txt)',
  })
  const mdBtn = within(formatGroup).getByRole('button', {
    name: 'Markdown (.md)',
  })
  expect(txtBtn.getAttribute('aria-pressed')).toBe('true')
  expect(mdBtn.getAttribute('aria-pressed')).toBe('false')

  await user.click(mdBtn)
  expect(mdBtn.getAttribute('aria-pressed')).toBe('true')

  const modeGroup = within(editor).getByRole('group', { name: 'Markdown view' })
  await user.click(within(modeGroup).getByRole('button', { name: 'Preview' }))
  expect(
    within(editor).getByLabelText('Markdown preview'),
  ).toBeTruthy()
  await user.click(within(modeGroup).getByRole('button', { name: 'Write' }))

  await user.type(within(editor).getByLabelText('Note title'), 'Kinematics')
  await user.type(within(editor).getByLabelText('Note topic'), 'Physics')
  await user.type(within(editor).getByLabelText('Note content'), '# Motion')

  await user.click(screen.getByRole('button', { name: 'Save note' }))
  await waitFor(() =>
    expect(within(footer).getByLabelText('Download saved file')).toBeTruthy(),
  )
  expect(within(footer).getByLabelText('Delete note')).toBeTruthy()
}, 15000)
