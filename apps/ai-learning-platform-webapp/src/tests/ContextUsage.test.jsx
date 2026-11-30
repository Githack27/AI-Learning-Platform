import { test, expect, vi, afterEach } from 'vitest'
import { render, screen, cleanup } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import ContextUsage from '../components/chat/ContextUsage.jsx'
import { api } from '../lib/api.js'
vi.mock('../lib/api.js', () => ({ api: vi.fn() }))
afterEach(cleanup)
test('context popover shows gateway spend, gates compacting on full token limit, and closes on outside click', async () => {
  api.mockResolvedValue({
    available: true,
    source: 'litellm',
    periods: [
      {
        label: 'Today',
        spend: 0.0123,
        limit: null,
        resetsAt: '2026-12-01T18:30:00Z',
      },
    ],
  })
  const user = userEvent.setup(),
    compact = vi.fn()
  const { rerender } = render(
    <div>
      <button type="button">Outside target</button>
      <ContextUsage
        usage={{
          inputTokens: 800,
          outputTokens: 100,
          totalTokens: 900,
          contextWindow: 1000,
        }}
        onCompact={compact}
      />
    </div>,
  )
  expect(screen.getByRole('progressbar').getAttribute('aria-valuenow')).toBe(
    '90',
  )
  await user.click(screen.getByLabelText('Context usage'))
  await screen.findByText('$0.0123')
  expect(api).toHaveBeenCalledWith('/assistant/usage')
  const disabledCompact = screen.getByRole('button', {
    name: 'Compact conversation',
  })
  expect(disabledCompact.disabled).toBe(true)
  expect(disabledCompact.className).toContain('disabled:text-slate-400')
  await user.click(disabledCompact)
  expect(compact).not.toHaveBeenCalled()

  await user.click(screen.getByRole('button', { name: 'Outside target' }))
  expect(
    screen.queryByRole('dialog', { name: 'Context usage details' }),
  ).toBeNull()

  rerender(
    <div>
      <button type="button">Outside target</button>
      <ContextUsage
        usage={{
          inputTokens: 900,
          outputTokens: 100,
          totalTokens: 1000,
          contextWindow: 1000,
        }}
        onCompact={compact}
      />
    </div>,
  )
  await user.click(screen.getByLabelText('Context usage'))
  const enabledCompact = await screen.findByRole('button', {
    name: 'Compact conversation',
  })
  expect(enabledCompact.disabled).toBe(false)
  await user.click(enabledCompact)
  expect(compact).toHaveBeenCalledOnce()
})
test('unknown gateway usage does not invent a percentage or spending limit', async () => {
  api.mockResolvedValue({ available: false })
  const user = userEvent.setup()
  render(<ContextUsage />)
  expect(
    screen.getByRole('progressbar').getAttribute('aria-valuenow'),
  ).toBeNull()
  await user.click(screen.getByLabelText('Context usage'))
  await screen.findByText('Spend unavailable from LiteLLM.')
  expect(
    screen.getByText('Context usage unavailable from LiteLLM.'),
  ).toBeTruthy()
})
