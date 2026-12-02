import { useState } from 'react'
import { afterEach, expect, test, vi } from 'vitest'
import { cleanup, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import SelectDropdown from '../components/ui/dropdown/SelectDropdown.jsx'
import MultiSelectDropdown from '../components/ui/dropdown/MultiSelectDropdown.jsx'

afterEach(cleanup)
const options = [
  { id: 1, name: 'Central Board of Secondary Education', short_name: 'CBSE' },
  { id: 2, name: 'Tamil Nadu State Board' },
  { id: 3, name: 'Unavailable board', disabled: true },
]
function Controlled({ multiple = false, onChange = () => {}, ...props }) {
  const [value, setValue] = useState(multiple ? [] : null)
  const Component = multiple ? MultiSelectDropdown : SelectDropdown
  return (
    <Component
      label="Education board"
      options={options}
      value={value}
      onChange={(next) => {
        setValue(next)
        onChange(next)
      }}
      {...props}
    />
  )
}

test('single select searches names and abbreviations, returns a numeric value and clears', async () => {
  const user = userEvent.setup()
  const changed = vi.fn()
  render(<Controlled allowSearch onChange={changed} />)
  const trigger = screen.getByRole('combobox', { name: 'Education board' })
  await user.click(trigger)
  const search = screen.getByRole('searchbox', {
    name: 'Search Education board',
  })
  expect(document.activeElement).toBe(search)
  await user.type(search, 'cbse')
  expect(screen.getAllByRole('option')).toHaveLength(1)
  await user.keyboard('{Enter}')
  expect(changed).toHaveBeenLastCalledWith(1)
  expect(trigger.getAttribute('aria-expanded')).toBe('false')
  expect(document.activeElement).toBe(trigger)
  await user.click(
    screen.getByRole('button', { name: 'Clear Education board' }),
  )
  expect(changed).toHaveBeenLastCalledWith(null)
})

test('allowSearch=false hides search, supports typeahead and skips disabled options', async () => {
  const user = userEvent.setup()
  const changed = vi.fn()
  render(<Controlled allowSearch={false} onChange={changed} />)
  screen.getByRole('combobox').focus()
  await user.keyboard('{ArrowDown}{End}{Enter}')
  expect(changed).toHaveBeenLastCalledWith(2)
  await user.click(screen.getByRole('combobox'))
  expect(screen.queryByRole('searchbox')).toBeNull()
  await user.keyboard('c{Enter}')
  expect(changed).toHaveBeenLastCalledWith(1)
})

test('multi select returns arrays, preserves selections across search, and removes tags', async () => {
  const user = userEvent.setup()
  const changed = vi.fn()
  render(<Controlled multiple allowSearch onChange={changed} />)
  await user.click(screen.getByRole('combobox'))
  await user.click(screen.getByRole('option', { name: options[0].name }))
  expect(changed).toHaveBeenLastCalledWith([1])
  const search = screen.getByRole('searchbox')
  await user.type(search, 'tamil')
  await user.keyboard('{Enter}')
  expect(changed).toHaveBeenLastCalledWith([1, 2])
  expect(screen.getByRole('listbox').getAttribute('aria-multiselectable')).toBe(
    'true',
  )
  await user.click(screen.getByRole('button', { name: 'Done' }))
  await user.click(
    screen.getByRole('button', { name: `Remove ${options[0].name}` }),
  )
  expect(changed).toHaveBeenLastCalledWith([2])
  await user.click(
    screen.getByRole('button', { name: 'Clear Education board' }),
  )
  expect(changed).toHaveBeenLastCalledWith([])
})

test('no-match feedback, escape, outside click and Tab close the popup without submitting', async () => {
  const user = userEvent.setup()
  render(
    <>
      <Controlled allowSearch />
      <button type="button">Next field</button>
    </>,
  )
  const trigger = screen.getByRole('combobox')
  await user.click(trigger)
  await user.type(screen.getByRole('searchbox'), 'no-such-board')
  expect(screen.getByRole('status').textContent).toContain('No matches')
  await user.keyboard('{Enter}')
  expect(trigger.getAttribute('aria-expanded')).toBe('true')
  await user.keyboard('{Escape}')
  expect(document.activeElement).toBe(trigger)
  await user.click(trigger)
  expect(screen.getByRole('searchbox').value).toBe('')
  await user.tab()
  expect(document.activeElement).toBe(
    screen.getByRole('button', { name: 'Next field' }),
  )
  await user.click(trigger)
  await user.click(document.body)
  expect(screen.queryByRole('listbox')).toBeNull()
})

test('required selection participates in form validation and disabled controls do not open', async () => {
  const user = userEvent.setup()
  const submitted = vi.fn((event) => event.preventDefault())
  const view = render(
    <form onSubmit={submitted}>
      <Controlled required name="education_board_id" />
      <button>Continue</button>
    </form>,
  )
  await user.click(screen.getByRole('button', { name: 'Continue' }))
  expect(submitted).not.toHaveBeenCalled()
  expect(screen.getByText('Please select an option.')).toBeTruthy()
  expect(document.activeElement).toBe(screen.getByRole('combobox'))
  await user.keyboard('{ArrowDown}{Enter}')
  await user.click(screen.getByRole('button', { name: 'Continue' }))
  expect(submitted).toHaveBeenCalledOnce()
  expect(
    new FormData(view.container.querySelector('form')).get(
      'education_board_id',
    ),
  ).toBe('1')
  view.rerender(<Controlled disabled />)
  await user.click(screen.getByRole('combobox'))
  expect(screen.queryByRole('listbox')).toBeNull()
})

test('multi select without search supports toggling with the keyboard', async () => {
  const user = userEvent.setup()
  const changed = vi.fn()
  render(<Controlled multiple allowSearch={false} onChange={changed} />)
  screen.getByRole('combobox').focus()
  await user.keyboard('{ArrowDown}{Enter}{ArrowDown} {ArrowUp}{Enter}')
  expect(changed.mock.calls.map(([value]) => value)).toEqual([[1], [1, 2], [2]])
  expect(screen.queryByRole('searchbox')).toBeNull()
})

test('widens and right-aligns popup menu independently of a compact trigger', async () => {
  const user = userEvent.setup()
  render(<Controlled menuMinWidth={300} menuAlign="end" />)
  const trigger = screen.getByRole('combobox', { name: 'Education board' })
  vi.spyOn(trigger, 'getBoundingClientRect').mockReturnValue({
    left: 420,
    right: 560,
    width: 140,
    top: 400,
    bottom: 428,
    height: 28,
  })
  await user.click(trigger)
  const popup = screen.getByRole('listbox', {
    name: 'Education board',
  }).parentElement
  expect(popup.style.width).toBe('300px')
  expect(popup.style.left).toBe('260px')
})
