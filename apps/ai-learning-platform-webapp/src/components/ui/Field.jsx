import { useId, useState } from 'react'
import SelectDropdown from './dropdown/SelectDropdown.jsx'
import {
  errorClass,
  hintClass,
  inputBaseClass,
  inputErrorClass,
  inputNormalClass,
  labelClass,
  optionalBadgeClass,
} from './styles.js'

export function Field({ label, optional, error, hint, ...props }) {
  const id = useId()
  return (
    <div className="flex min-w-0 flex-col gap-1.5">
      <label className={labelClass} htmlFor={id}>
        {label}
        {optional && <span className={optionalBadgeClass}>Optional</span>}
      </label>
      <input
        id={id}
        className={`${inputBaseClass} ${error ? inputErrorClass : inputNormalClass}`}
        aria-invalid={!!error}
        aria-describedby={error || hint ? `${id}-hint` : undefined}
        {...props}
      />
      {(error || hint) && (
        <span id={`${id}-hint`} className={error ? errorClass : hintClass}>
          {error || hint}
        </span>
      )}
    </div>
  )
}

export function PasswordField({ label = 'Password', error, hint, ...props }) {
  const [visible, setVisible] = useState(false)
  const id = useId()
  return (
    <div className="flex min-w-0 flex-col gap-1.5">
      <label className={labelClass} htmlFor={id}>
        {label}
      </label>
      <div className="relative">
        <input
          id={id}
          type={visible ? 'text' : 'password'}
          className={`${inputBaseClass} pr-16 ${error ? inputErrorClass : inputNormalClass}`}
          aria-invalid={!!error}
          aria-describedby={error || hint ? `${id}-hint` : undefined}
          {...props}
        />
        <button
          type="button"
          className="absolute top-1/2 right-2 -translate-y-1/2 rounded-lg px-2.5 py-1 text-xs font-semibold text-slate-500 transition-colors hover:bg-slate-100 hover:text-slate-900"
          onClick={() => setVisible(!visible)}
          aria-label={`${visible ? 'Hide' : 'Show'} ${label.toLowerCase()}`}
        >
          {visible ? 'Hide' : 'Show'}
        </button>
      </div>
      {(error || hint) && (
        <span id={`${id}-hint`} className={error ? errorClass : hintClass}>
          {error || hint}
        </span>
      )}
    </div>
  )
}

export function SelectField({
  options = [],
  placeholder = 'Select an option',
  ...props
}) {
  return (
    <SelectDropdown
      {...props}
      options={options}
      placeholder={placeholder}
      onChange={(value) =>
        props.onChange?.({ target: { value: value ?? '', name: props.name } })
      }
    />
  )
}

export function Icon({ name, size = 22, ...props }) {
  const paths = {
    school: (
      <>
        <path d="m3 9 9-6 9 6-9 6-9-6Z" />
        <path d="M7 12v6c3 3 7 3 10 0v-6M21 9v8" />
      </>
    ),
    college: (
      <>
        <path d="m3 8 9-5 9 5H3ZM4 21h16M6 11v7m6-7v7m6-7v7" />
      </>
    ),
    graduate: (
      <>
        <path d="M7 3h10v12H7zM9 7h6m-6 4h6M9 15l-1 6 4-2 4 2-1-6" />
      </>
    ),
    professional: (
      <>
        <rect x="3" y="7" width="18" height="14" rx="3" />
        <path d="M8 7V4h8v3M3 12c6 4 12 4 18 0m-9 1v3" />
      </>
    ),
    independent: (
      <>
        <path d="M12 20c-3-3-6-3-9-3V4c4 0 6 0 9 3 3-3 5-3 9-3v13c-3 0-6 0-9 3ZM12 7v13" />
      </>
    ),
    check: <path d="m5 12 4 4L19 6" />,
    spark: (
      <>
        <path d="m12 3 2.5 6.5L21 12l-6.5 2.5L12 21l-2.5-6.5L3 12l6.5-2.5L12 3Z" />
        <path d="m20 2 1 2 2 1-2 1-1 2-1-2-2-1 2-1 1-2Z" />
      </>
    ),
    shield: (
      <>
        <path d="m12 3 8 3v6c0 5-8 9-8 9s-8-4-8-9V6l8-3Z" />
        <path d="m8 12 3 3 5-6" />
      </>
    ),
  }
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.65"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      {...props}
    >
      {paths[name] || paths.independent}
    </svg>
  )
}
