import { Field, PasswordField } from '../ui/Field.jsx'

export default function AccountStep({ account, setAccount, errors }) {
  const field = (name) => ({
    name,
    value: account[name],
    onChange: (e) =>
      setAccount((prev) => ({ ...prev, [name]: e.target.value })),
    error: errors[`account.${name}`],
  })
  const strength =
    account.password.length >= 16
      ? 3
      : account.password.length >= 12
        ? 2
        : account.password.length
          ? 1
          : 0

  const barColors = [
    strength >= 1 ? (strength === 1 ? 'bg-amber-400' : strength === 2 ? 'bg-sky-500' : 'bg-emerald-500') : 'bg-slate-200',
    strength >= 2 ? (strength === 2 ? 'bg-sky-500' : 'bg-emerald-500') : 'bg-slate-200',
    strength >= 3 ? 'bg-emerald-500' : 'bg-slate-200',
  ]

  return (
    <>
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <Field
          label="First name"
          required
          maxLength={100}
          autoComplete="given-name"
          placeholder="Your first name"
          {...field('first_name')}
        />
        <Field
          label="Last name"
          optional
          maxLength={100}
          autoComplete="family-name"
          placeholder="Your last name"
          {...field('last_name')}
        />
      </div>
      <Field
        label="Username"
        required
        minLength={3}
        maxLength={30}
        pattern="[a-zA-Z0-9_]+"
        autoComplete="username"
        autoCapitalize="none"
        spellCheck={false}
        placeholder="Choose your username"
        hint="3–30 characters. Letters, numbers and underscores."
        {...field('username')}
      />
      <Field
        label="Email address"
        type="email"
        required
        maxLength={254}
        autoComplete="email"
        placeholder="you@example.com"
        {...field('email')}
      />
      <Field
        label="Mobile number"
        type="tel"
        optional
        maxLength={13}
        pattern="(\+91)?[6-9][0-9]{9}"
        autoComplete="tel"
        placeholder="9876543210"
        hint="An Indian mobile number, with or without +91."
        {...field('phone_number')}
      />
      <PasswordField
        required
        minLength={12}
        maxLength={128}
        autoComplete="new-password"
        placeholder="Create a strong password"
        hint="Use at least 12 characters. A memorable passphrase works well."
        {...field('password')}
      />
      {strength > 0 && (
        <div className="-mt-1.5 flex items-center gap-1.5">
          {barColors.map((color, idx) => (
            <span
              key={idx}
              className={`h-1.5 w-10 rounded-full transition-colors ${color}`}
            />
          ))}
          <small className="ml-1.5 text-xs font-medium text-slate-500">
            {strength === 1
              ? 'Keep going'
              : strength === 2
                ? 'Good length'
                : 'Great length'}
          </small>
        </div>
      )}
      <PasswordField
        label="Confirm password"
        required
        minLength={12}
        maxLength={128}
        autoComplete="new-password"
        placeholder="Re-enter your password"
        {...field('confirm_password')}
      />
    </>
  )
}
