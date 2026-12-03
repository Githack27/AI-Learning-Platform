import { useState } from 'react'
import { afterEach, expect, test, vi } from 'vitest'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import WorkspaceLayout from '../components/workspace/WorkspaceLayout.jsx'

afterEach(cleanup)

function dragSeparator(separator, container, targetClientX, containerWidth = 1000) {
  vi.spyOn(container, 'getBoundingClientRect').mockReturnValue({
    left: 0,
    top: 0,
    right: containerWidth,
    bottom: 600,
    width: containerWidth,
    height: 600,
    x: 0,
    y: 0,
    toJSON() {},
  })

  fireEvent.pointerDown(separator, { clientX: containerWidth / 2 })
  const moveEvent = new Event('pointermove', { bubbles: true })
  Object.defineProperty(moveEvent, 'clientX', { value: targetClientX })
  fireEvent(window, moveEvent)
  fireEvent(window, new Event('pointerup', { bubbles: true }))
}

test('renders two default 60-40 sections with controls only on the right section', () => {
  render(<WorkspaceLayout onSignOut={vi.fn()} />)

  const panes = screen.getByRole('main')
  const left = screen.getByRole('region', { name: 'Section 1' })
  const right = screen.getByRole('region', { name: 'Section 2' })
  const separator = screen.getByRole('separator', { name: 'Resize sections' })

  expect(left.querySelector('[data-section-body]').childNodes).toHaveLength(0)
  expect(right.querySelector('[data-section-body]').childNodes).toHaveLength(0)
  expect(left.querySelectorAll('button')).toHaveLength(0)
  expect(right.querySelectorAll('button')).toHaveLength(2)
  expect(screen.getByRole('button', { name: 'Collapse Section 2' })).toBeTruthy()
  expect(
    screen.getByRole('button', { name: 'Expand Section 2 to full screen' }),
  ).toBeTruthy()
  expect(panes.style.getPropertyValue('--left-pane-size')).toBe('60%')
  expect(separator.getAttribute('aria-valuenow')).toBe('60')
  expect(
    screen.queryByRole('button', { name: 'Reset to default split view' }),
  ).toBeNull()
})

test('resizes both sections bi-directionally via drag and keyboard, and resets on close or double-click', async () => {
  const user = userEvent.setup()
  render(<WorkspaceLayout onSignOut={vi.fn()} />)

  const panes = screen.getByRole('main')
  const separator = screen.getByRole('separator', { name: 'Resize sections' })

  dragSeparator(separator, panes, 320)
  expect(separator.getAttribute('aria-valuenow')).toBe('32')
  expect(panes.style.getPropertyValue('--left-pane-size')).toBe('32%')

  dragSeparator(separator, panes, 740)
  expect(separator.getAttribute('aria-valuenow')).toBe('74')
  expect(panes.style.getPropertyValue('--left-pane-size')).toBe('74%')

  await user.click(
    screen.getByRole('button', { name: 'Reset to default split view' }),
  )
  expect(separator.getAttribute('aria-valuenow')).toBe('60')
  expect(
    screen.queryByRole('button', { name: 'Reset to default split view' }),
  ).toBeNull()

  separator.focus()
  await user.keyboard('{ArrowLeft}{ArrowLeft}')
  expect(separator.getAttribute('aria-valuenow')).toBe('50')
  await user.keyboard('{ArrowRight}')
  expect(separator.getAttribute('aria-valuenow')).toBe('55')
  await user.dblClick(separator)
  expect(separator.getAttribute('aria-valuenow')).toBe('60')
})

test('collapsing the right section expands the left section and restores sideways via the pill or close icon', async () => {
  const user = userEvent.setup()
  const { rerender } = render(<WorkspaceLayout onSignOut={vi.fn()} />)

  await user.click(screen.getByRole('button', { name: 'Collapse Section 2' }))
  expect(screen.queryByRole('region', { name: 'Section 2' })).toBeNull()
  expect(screen.queryByRole('separator', { name: 'Resize sections' })).toBeNull()
  expect(
    screen.getByRole('region', { name: 'Section 1' }).className,
  ).toContain('basis-full')

  const pill = screen.getByRole('button', { name: 'Restore right section' })
  expect(pill.textContent).toBe('')
  await user.click(pill)

  expect(screen.getByRole('region', { name: 'Section 1' })).toBeTruthy()
  expect(screen.getByRole('region', { name: 'Section 2' })).toBeTruthy()
  expect(
    screen.getByRole('separator', { name: 'Resize sections' }).getAttribute('aria-valuenow'),
  ).toBe('60')

  rerender(<WorkspaceLayout onSignOut={vi.fn()} rightTitle="Lessons" />)
  await user.click(screen.getByRole('button', { name: 'Collapse Section 2' }))
  expect(
    screen.getByRole('button', { name: 'Restore Lessons' }).textContent,
  ).toBe('Lessons')

  await user.click(
    screen.getByRole('button', { name: 'Reset to default split view' }),
  )
  expect(screen.getByRole('region', { name: 'Section 2' })).toBeTruthy()
})

test('expanding the right section enters full screen with minimize toggle and restores normal split', async () => {
  const user = userEvent.setup()
  render(<WorkspaceLayout onSignOut={vi.fn()} />)

  const panes = screen.getByRole('main')
  const separator = screen.getByRole('separator', { name: 'Resize sections' })
  dragSeparator(separator, panes, 680)

  await user.click(
    screen.getByRole('button', { name: 'Expand Section 2 to full screen' }),
  )
  expect(screen.queryByRole('region', { name: 'Section 1' })).toBeNull()
  expect(screen.getByRole('region', { name: 'Section 2' })).toBeTruthy()
  expect(screen.getByRole('button', { name: 'Collapse Section 2' })).toBeTruthy()

  await user.click(screen.getByRole('button', { name: 'Minimize Section 2' }))
  expect(screen.getByRole('region', { name: 'Section 1' })).toBeTruthy()
  expect(screen.getByRole('region', { name: 'Section 2' })).toBeTruthy()

  await user.click(
    screen.getByRole('button', { name: 'Expand Section 2 to full screen' }),
  )
  await user.click(
    screen.getByRole('button', { name: 'Reset to default split view' }),
  )
  expect(screen.getByRole('region', { name: 'Section 1' })).toBeTruthy()
  expect(
    screen.getByRole('separator', { name: 'Resize sections' }).getAttribute('aria-valuenow'),
  ).toBe('60')
})

test('preserves embedded component state inside sections across collapse and fullscreen toggles', async () => {
  const user = userEvent.setup()
  function StatefulDraft({ label }) {
    const [text, setText] = useState('')
    return (
      <input
        aria-label={label}
        value={text}
        onChange={(e) => setText(e.target.value)}
      />
    )
  }

  render(
    <WorkspaceLayout
      onSignOut={vi.fn()}
      leftContent={<StatefulDraft label="Left draft" />}
      rightContent={<StatefulDraft label="Right draft" />}
    />,
  )

  await user.type(screen.getByRole('textbox', { name: 'Left draft' }), 'Keep left')
  await user.type(screen.getByRole('textbox', { name: 'Right draft' }), 'Keep right')

  await user.click(
    screen.getByRole('button', { name: 'Expand Section 2 to full screen' }),
  )
  expect(screen.queryByRole('textbox', { name: 'Left draft' })).toBeNull()
  await user.click(screen.getByRole('button', { name: 'Collapse Section 2' }))
  expect(screen.queryByRole('textbox', { name: 'Right draft' })).toBeNull()
  await user.click(screen.getByRole('button', { name: 'Restore right section' }))

  expect(screen.getByRole('textbox', { name: 'Left draft' }).value).toBe('Keep left')
  expect(screen.getByRole('textbox', { name: 'Right draft' }).value).toBe('Keep right')
})

test('triggers sign out and renders error alerts', async () => {
  const user = userEvent.setup()
  const onSignOut = vi.fn()
  render(<WorkspaceLayout onSignOut={onSignOut} error="Unable to sign out." />)

  expect(screen.getByRole('alert').textContent).toBe('Unable to sign out.')
  await user.click(screen.getByRole('button', { name: 'Sign out' }))
  expect(onSignOut).toHaveBeenCalledTimes(1)
})

test('enforces asymmetric minLeftPx and minRightPx limits on drag and keyboard resize', () => {
  render(
    <WorkspaceLayout
      onSignOut={vi.fn()}
      minLeftPx={420}
      minRightPx={360}
    />,
  )

  const panes = screen.getByRole('main')
  const separator = screen.getByRole('separator', { name: 'Resize sections' })

  dragSeparator(separator, panes, 100, 1920)
  expect(panes.style.getPropertyValue('--left-pane-size')).toBe('21.9%')

  dragSeparator(separator, panes, 1850, 1920)
  expect(panes.style.getPropertyValue('--left-pane-size')).toBe('81.3%')

  fireEvent.keyDown(separator, { key: 'ArrowRight' })
  expect(panes.style.getPropertyValue('--left-pane-size')).toBe('81.3%')
})
