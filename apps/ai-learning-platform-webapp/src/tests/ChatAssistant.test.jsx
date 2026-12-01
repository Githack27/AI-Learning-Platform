import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import {
  cleanup,
  render,
  screen,
  within,
  waitFor,
} from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import LearningWorkspace from '../components/workspace/LearningWorkspace.jsx'
import PagesDropdown from '../components/workspace/PagesDropdown.jsx'
import { api } from '../lib/api.js'
vi.mock('../lib/api.js', () => ({ api: vi.fn() }))
let settings, history
beforeEach(() => {
  history = []
  settings = {
    version: 1,
    provider: 'openai',
    model: 'gpt-example',
    modelInfo: { id: 'gpt-example', contextWindow: 32000 },
    customInstructions: '',
    includePrivateDocuments: false,
    tavilyConfigured: false,
    providers: [{ id: 'openai', name: 'OpenAI', requiresKey: true }],
    connections: [
      {
        provider: 'openai',
        keyConfigured: true,
        models: [
          { id: 'gpt-example', name: 'Example model' },
          { id: 'gpt-second', name: 'Second model' },
        ],
      },
    ],
  }
  api.mockReset().mockImplementation(async (path, options = {}) => {
    if (path === '/assistant/settings' && options.method === 'PUT') {
      settings = {
        ...settings,
        ...options.body,
        tavilyConfigured: !!options.body.tavilyKey,
        version: settings.version + 1,
      }
      return settings
    }
    if (path === '/assistant/settings') return settings
    if (path === '/assistant/settings/providers/openai') return settings
    if (path === '/assistant/model') {
      settings = { ...settings, ...options.body, version: settings.version + 1 }
      return settings
    }
    if (path === '/assistant/conversations') return history
    if (path.startsWith('/assistant/conversations/'))
      return history.find((row) => row.id === path.split('/').at(-1))
    if (path === '/assistant/chat') {
      const id = options.body.conversationId || crypto.randomUUID(),
        message = {
          id: options.body.requestId + '-assistant',
          role: 'assistant',
          content: 'Here is a simple explanation.',
          provider: 'openai',
          model: 'gpt-example-actual',
          requestedModel: 'gpt-example',
          repliedAt: '2026-11-30T09:30:00Z',
          usage: {
            inputTokens: 500,
            outputTokens: 20,
            totalTokens: 520,
            contextWindow: 32000,
            source: 'provider',
          },
        }
      const previous = history.find((row) => row.id === id),
        conversation = {
          id,
          title: previous?.title || options.body.message,
          messages: [
            ...(previous?.messages || []),
            {
              id: options.body.requestId + '-user',
              role: 'user',
              content: options.body.message,
            },
            message,
          ],
        }
      history = [conversation, ...history.filter((row) => row.id !== id)]
      return { conversationId: id, message }
    }
    return []
  })
})

afterEach(cleanup)

const userFixture = { first_name: 'John', last_name: 'Doe' }

test('renders Personal Assistant history dropdown, + action, Pages menu, and empty composer', async () => {
  const user = userEvent.setup()
  render(<LearningWorkspace user={userFixture} onSignOut={vi.fn()} />)

  const assistantTrigger = screen.getByRole('button', {
    name: /Personal Assistant/,
  })
  expect(assistantTrigger.getAttribute('aria-expanded')).toBe('false')
  expect(screen.getByRole('button', { name: 'New conversation' })).toBeTruthy()
  expect(screen.getByRole('button', { name: 'Pages' })).toBeTruthy()
  expect(screen.getByPlaceholderText('Ask about anything...')).toBeTruthy()
  expect(screen.getByRole('button', { name: 'Send message' }).disabled).toBe(
    true,
  )

  await user.click(assistantTrigger)
  const dialog = screen.getByRole('dialog', { name: 'Chat histories' })
  expect(
    within(dialog).getByRole('button', { name: 'New conversation' }),
  ).toBeTruthy()
  expect(
    within(dialog).getByRole('searchbox', { name: 'Search conversations' }),
  ).toBeTruthy()
  expect(within(dialog).getByText('No conversations yet.')).toBeTruthy()
})

test('records, searches, and switches conversations inside the Personal Assistant dropdown', async () => {
  const user = userEvent.setup()
  render(<LearningWorkspace user={userFixture} onSignOut={vi.fn()} />)

  const input = screen.getByRole('textbox', { name: 'Message assistant' })
  await user.type(input, 'Explain quadratic equations')
  await user.click(screen.getByRole('button', { name: 'Send message' }))
  await screen.findByText('Here is a simple explanation.')

  expect(
    within(screen.getByRole('log', { name: 'Chat messages' })).getByText(
      'Explain quadratic equations',
    ),
  ).toBeTruthy()
  expect(
    screen.getByRole('button', { name: /Personal Assistant/ }).textContent,
  ).toContain('1')

  await user.click(screen.getByRole('button', { name: 'New conversation' }))
  expect(screen.queryByRole('log', { name: 'Chat messages' })).toBeNull()

  await user.type(input, 'Practice algebra problems{Enter}')
  await screen.findByText('Here is a simple explanation.')
  expect(
    screen.getByRole('button', { name: /Personal Assistant/ }).textContent,
  ).toContain('2')

  await user.click(screen.getByRole('button', { name: /Personal Assistant/ }))
  const dialog = screen.getByRole('dialog', { name: 'Chat histories' })

  await user.type(
    within(dialog).getByRole('searchbox', { name: 'Search conversations' }),
    'quadratic',
  )
  expect(
    within(dialog).queryByRole('button', { name: /Practice algebra problems/ }),
  ).toBeNull()

  await user.click(
    within(dialog).getByRole('button', { name: /Explain quadratic equations/ }),
  )
  expect(
    within(screen.getByRole('log', { name: 'Chat messages' })).getByText(
      'Explain quadratic equations',
    ),
  ).toBeTruthy()
})

test('opens settings only from the left header, fetches models and clears entered keys', async () => {
  const user = userEvent.setup()
  render(<LearningWorkspace user={userFixture} onSignOut={vi.fn()} />)
  const gear = screen.getByRole('button', { name: 'Assistant settings' })
  expect(
    within(screen.getByRole('region', { name: 'Section 1' })).getByRole(
      'button',
      { name: 'Assistant settings' },
    ),
  ).toBe(gear)
  await user.click(gear)
  await screen.findByRole('heading', { name: 'Make it your own.' })
  const key = screen.getByLabelText('Provider API key')
  await user.type(key, 'private-provider-key')
  await user.click(screen.getByRole('button', { name: 'Refresh models' }))
  await waitFor(() => expect(key.value).toBe(''))
  expect(api).toHaveBeenCalledWith(
    '/assistant/settings/providers/openai',
    expect.objectContaining({ body: { key: 'private-provider-key' } }),
  )
  const tavily = screen.getByLabelText('Tavily API key')
  await user.type(tavily, 'tvly-example')
  await user.type(
    screen.getByLabelText(/Custom instructions/),
    'Use Tamil examples',
  )
  await user.click(screen.getByRole('button', { name: 'Save preferences' }))
  await waitFor(() => expect(tavily.value).toBe(''))
  await user.click(screen.getByRole('button', { name: 'Back to Home' }))
  expect(
    screen.queryByRole('heading', { name: 'Make it your own.' }),
  ).toBeNull()
  await user.click(screen.getByRole('button', { name: 'Pages' }))
  expect(
    within(screen.getByRole('menu', { name: 'Pages menu' })).queryByText(
      'Assistant settings',
    ),
  ).toBeNull()
})

test('shows actual model and context usage and persists composer model changes', async () => {
  const user = userEvent.setup()
  render(<LearningWorkspace user={userFixture} onSignOut={vi.fn()} />)
  const modelTrigger = await screen.findByRole('combobox', {
    name: 'Chat model',
  })
  const contextSummary = screen.getByLabelText('Context usage')
  expect(contextSummary.querySelector('svg')).toBeTruthy()
  expect(contextSummary.textContent).not.toContain('⌄')
  await user.type(
    screen.getByRole('textbox', { name: 'Message assistant' }),
    'Explain gravity{Enter}',
  )
  await screen.findByText('Here is a simple explanation.')
  expect(
    screen
      .getByRole('progressbar', { name: 'Context used' })
      .getAttribute('aria-valuenow'),
  ).toBe('2')
  expect(modelTrigger.textContent).toContain('gpt-example-actual')
  vi.spyOn(modelTrigger, 'getBoundingClientRect').mockReturnValue({
    left: 420,
    right: 560,
    width: 140,
    top: 500,
    bottom: 528,
    height: 28,
  })
  await user.click(modelTrigger)
  expect(
    screen.getByRole('listbox', { name: 'Chat model' }).parentElement.style
      .width,
  ).toBe('300px')
  await user.click(screen.getByRole('option', { name: /Second model/ }))
  await waitFor(() =>
    expect(api).toHaveBeenCalledWith(
      '/assistant/model',
      expect.objectContaining({
        body: expect.objectContaining({ model: 'gpt-second' }),
      }),
    ),
  )
  expect(
    screen
      .getByRole('progressbar', { name: 'Context used' })
      .getAttribute('aria-valuenow'),
  ).toBeNull()
})

test('opens Pages dropdown with Home active by default and restores via Home pill when collapsed', async () => {
  const user = userEvent.setup()
  render(<LearningWorkspace user={userFixture} onSignOut={vi.fn()} />)

  const pagesTrigger = screen.getByRole('button', { name: 'Pages' })
  await user.click(pagesTrigger)

  const menu = screen.getByRole('menu', { name: 'Pages menu' })
  const homeItem = within(menu).getByRole('menuitemradio', { name: 'Home' })
  expect(homeItem.getAttribute('aria-checked')).toBe('true')

  await user.keyboard('{Escape}')
  expect(screen.queryByRole('menu', { name: 'Pages menu' })).toBeNull()

  await user.click(screen.getByRole('button', { name: 'Collapse Section 2' }))
  expect(screen.getByRole('button', { name: 'Restore Home' })).toBeTruthy()
})

test('PagesDropdown supports empty fallback and invokes selection callback when items are supplied', async () => {
  const user = userEvent.setup()
  const onSelectPage = vi.fn()
  const { rerender } = render(<PagesDropdown />)

  await user.click(screen.getByRole('button', { name: 'Pages' }))
  expect(
    within(screen.getByRole('menu', { name: 'Pages menu' })).getByText(
      'No pages available yet.',
    ),
  ).toBeTruthy()

  rerender(
    <PagesDropdown
      pages={[{ id: 'home', label: 'Home' }]}
      activePageId="home"
      onSelectPage={onSelectPage}
    />,
  )

  await user.click(screen.getByRole('menuitemradio', { name: 'Home' }))
  expect(onSelectPage).toHaveBeenCalledWith('home')
})

test('hides model label in responses, toggles reply time on click, copies messages, and closes open menus on outside click', async () => {
  const user = userEvent.setup()
  const writeText = vi.fn().mockResolvedValue(undefined)
  Object.defineProperty(navigator, 'clipboard', {
    configurable: true,
    value: { writeText },
  })
  render(<LearningWorkspace user={userFixture} onSignOut={vi.fn()} />)

  await screen.findByRole('combobox', { name: 'Chat model' })
  await user.type(
    screen.getByRole('textbox', { name: 'Message assistant' }),
    'What is inertia?{Enter}',
  )
  const responseText = await screen.findByText('Here is a simple explanation.')
  const log = screen.getByRole('log', { name: 'Chat messages' })
  expect(within(log).queryByText('gpt-example-actual')).toBeNull()

  const copyUser = screen.getByRole('button', { name: 'Copy message' })
  const copyResponse = screen.getByRole('button', { name: 'Copy response' })
  expect(copyUser.className).toContain('self-start')
  expect(copyResponse.className).toContain('self-end')

  await user.click(copyUser)
  expect(writeText).toHaveBeenCalledWith('What is inertia?')
  await user.click(copyResponse)
  expect(writeText).toHaveBeenCalledWith('Here is a simple explanation.')

  const expectedTime = new Intl.DateTimeFormat(undefined, {
    ...(new Date('2026-11-30T09:30:00Z').toDateString() ===
    new Date().toDateString()
      ? {}
      : { day: 'numeric', month: 'short' }),
    hour: 'numeric',
    minute: '2-digit',
  }).format(new Date('2026-11-30T09:30:00Z'))
  expect(within(log).queryByText(expectedTime)).toBeNull()
  await user.click(responseText)
  expect(within(log).getByText(expectedTime)).toBeTruthy()
  await user.click(responseText)
  expect(within(log).queryByText(expectedTime)).toBeNull()

  await user.click(screen.getByRole('button', { name: /Personal Assistant/ }))
  expect(screen.getByRole('dialog', { name: 'Chat histories' })).toBeTruthy()
  await user.click(screen.getByRole('button', { name: 'Pages' }))
  expect(screen.queryByRole('dialog', { name: 'Chat histories' })).toBeNull()
  expect(screen.getByRole('menu', { name: 'Pages menu' })).toBeTruthy()
  await user.click(screen.getByLabelText('Context usage'))
  expect(screen.queryByRole('menu', { name: 'Pages menu' })).toBeNull()
  expect(
    screen.getByRole('dialog', { name: 'Context usage details' }),
  ).toBeTruthy()
  await user.click(screen.getByRole('combobox', { name: 'Chat model' }))
  expect(
    screen.queryByRole('dialog', { name: 'Context usage details' }),
  ).toBeNull()
  expect(screen.getByRole('listbox', { name: 'Chat model' })).toBeTruthy()
  await user.click(screen.getByRole('textbox', { name: 'Message assistant' }))
  expect(screen.queryByRole('listbox', { name: 'Chat model' })).toBeNull()
})

test('expands chat composer cleanly up to max height and enables scroll only beyond it', async () => {
  const user = userEvent.setup()
  render(<LearningWorkspace user={userFixture} onSignOut={vi.fn()} />)

  const textbox = screen.getByRole('textbox', { name: 'Message assistant' })
  let mockScrollHeight = 110
  Object.defineProperty(textbox, 'scrollHeight', {
    configurable: true,
    get: () => mockScrollHeight,
  })

  await user.type(textbox, 'Multiline text')
  expect(textbox.style.height).toBe('110px')
  expect(textbox.style.overflowY).toBe('hidden')

  mockScrollHeight = 260
  await user.type(textbox, ' overflowing limit')
  expect(textbox.style.height).toBe('184px')
  expect(textbox.style.overflowY).toBe('auto')

  const composerCard = textbox.closest('.rounded-2xl')
  expect(composerCard.className).not.toContain('focus-within:ring-')
  expect(composerCard.className).not.toContain('focus-within:border-brand')
  expect(textbox.className).toContain('focus-visible:outline-none')
})

test('supports safe file attachments via +, rejects >100MB and script/bash files, and sends attached ids', async () => {
  const user = userEvent.setup({ applyAccept: false })
  const fetchSpy = vi.spyOn(globalThis, 'fetch').mockResolvedValue(
    new Response(
      JSON.stringify({
        id: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
        name: 'notes.txt',
        mime: 'text/plain',
        size: 16,
        pages: 1,
        warnings: [],
      }),
      { status: 201, headers: { 'content-type': 'application/json' } },
    ),
  )

  try {
    render(<LearningWorkspace user={userFixture} onSignOut={vi.fn()} />)
    await screen.findByRole('combobox', { name: 'Chat model' })

    const input = screen.getByLabelText('Choose attachment files')

    const shellScript = new File(['#!/bin/bash\necho hi'], 'run.sh', {
      type: 'application/x-sh',
    })
    await user.upload(input, shellScript)
    expect(screen.getByRole('alert').textContent).toContain('not allowed')
    expect(fetchSpy).not.toHaveBeenCalled()

    const disguisedBash = new File(
      ['#!/usr/bin/env bash\nset -euo pipefail\necho hi'],
      'disguised.txt',
      { type: 'text/plain' },
    )
    await user.upload(input, disguisedBash)
    expect(screen.getByRole('alert').textContent).toContain(
      'script or bash formatter',
    )
    expect(fetchSpy).not.toHaveBeenCalled()

    const oversized = {
      name: 'huge.pdf',
      size: 100 * 1024 * 1024 + 1,
      type: 'application/pdf',
    }
    const { validateAttachmentFile } = await import(
      '../components/chat/attachmentSecurity.js'
    )
    const sizeCheck = await validateAttachmentFile(oversized)
    expect(sizeCheck.ok).toBe(false)
    expect(sizeCheck.error).toContain('100 MB')

    const cleanFile = new File(['Newton laws note'], 'notes.txt', {
      type: 'text/plain',
    })
    await user.upload(input, cleanFile)

    await waitFor(() =>
      expect(fetchSpy).toHaveBeenCalledWith(
        '/api/assistant/attachments',
        expect.objectContaining({
          method: 'POST',
          headers: expect.objectContaining({
            'X-CSRF-Protection': '1',
            'X-Attachment-Name': 'notes.txt',
            'X-Attachment-Mime': 'text/plain',
          }),
        }),
      ),
    )
    const attachedBar = screen.getByLabelText('Attached files')
    expect(within(attachedBar).getByText('notes.txt')).toBeTruthy()

    await user.click(screen.getByRole('button', { name: 'Send message' }))
    await waitFor(() =>
      expect(api).toHaveBeenCalledWith(
        '/assistant/chat',
        expect.objectContaining({
          body: expect.objectContaining({
            attachmentIds: ['aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'],
          }),
        }),
      ),
    )
    const log = screen.getByRole('log', { name: 'Chat messages' })
    expect(within(log).getByText('notes.txt')).toBeTruthy()
  } finally {
    fetchSpy.mockRestore()
  }
})
