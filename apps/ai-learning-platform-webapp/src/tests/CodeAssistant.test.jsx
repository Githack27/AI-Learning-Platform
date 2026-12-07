import { afterEach, expect, test, vi } from 'vitest'
import { cleanup, render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import CodeEditorPage from '../components/pages/code/CodeEditorPage.jsx'
import { api } from '../lib/api.js'

vi.mock('../lib/api.js', () => ({ api: vi.fn() }))
vi.mock('../components/pages/code/SourceEditor.jsx', () => ({
  default: () => null,
}))

afterEach(() => {
  cleanup()
  sessionStorage.clear()
  api.mockReset()
})

test('opens the in-editor chat without a request and answers submitted questions in context', async () => {
  const user = userEvent.setup()
  const question = 'Does 6 count?'
  const reply = 'Only scores greater than 6 count.'
  api.mockResolvedValueOnce({ reply }).mockResolvedValueOnce({ reply: 'A 7 counts.' })
  sessionStorage.setItem('coding-draft:learner:clarity-log:language', 'python')
  sessionStorage.setItem('coding-draft:learner:clarity-log:python', 'score = 6')
  render(
    <CodeEditorPage
      userId="learner"
      initialProblemId="clarity-log"
      problems={[{ id: 'clarity-log', title: 'Clarity log', samples: [] }]}
    />,
  )

  const trigger = screen.getByRole('button', { name: 'Ask assistant' })
  await user.click(trigger)
  const chat = screen.getByRole('dialog', { name: 'Code Studio assistant' })
  const composer = within(chat).getByRole('textbox', { name: 'Your question' })
  const send = within(chat).getByRole('button', { name: 'Send' })
  expect(document.activeElement).toBe(composer)
  expect(send.disabled).toBe(true)
  expect(api).not.toHaveBeenCalled()
  expect(within(chat).queryByText('Thinking…')).toBeNull()

  await user.type(composer, question)
  expect(api).not.toHaveBeenCalled()
  await user.click(send)
  expect(await within(chat).findByText(reply)).toBeTruthy()
  expect(within(chat).getByText(question)).toBeTruthy()
  expect(api.mock.calls[0][0]).toBe('/coding/hint')
  expect(api.mock.calls[0][1].body).toEqual({
    challengeId: 'clarity-log',
    language: 'python',
    code: 'score = 6',
    question,
    history: [],
  })

  await user.type(composer, 'What about 7?{Enter}')
  expect(await within(chat).findByText('A 7 counts.')).toBeTruthy()
  expect(api.mock.calls[1][1].body.history).toEqual([{ question, reply }])

  await user.keyboard('{Escape}')
  expect(screen.queryByRole('dialog')).toBeNull()
  expect(document.activeElement).toBe(trigger)
  await user.click(trigger)
  expect(screen.getByText(reply)).toBeTruthy()
  expect(api).toHaveBeenCalledTimes(2)
})

test('restores the question so the learner can retry a failed request in the scratchpad', async () => {
  const user = userEvent.setup()
  api
    .mockRejectedValueOnce(new Error('The assistant is unavailable.'))
    .mockResolvedValueOnce({ reply: 'An integer represents a whole number.' })
  render(<CodeEditorPage userId="learner" />)

  await user.click(screen.getByRole('button', { name: 'Ask assistant' }))
  const chat = screen.getByRole('dialog', { name: 'Code Studio assistant' })
  const composer = within(chat).getByRole('textbox', { name: 'Your question' })
  const send = within(chat).getByRole('button', { name: 'Send' })

  await user.type(composer, 'What is an integer?{Enter}')
  expect((await within(chat).findByRole('alert')).textContent).toBe('The assistant is unavailable.')
  expect(composer.value).toBe('What is an integer?')
  await user.click(send)
  expect(await within(chat).findByText('An integer represents a whole number.')).toBeTruthy()
  expect(api.mock.calls[1][1].body).toEqual(api.mock.calls[0][1].body)
})
