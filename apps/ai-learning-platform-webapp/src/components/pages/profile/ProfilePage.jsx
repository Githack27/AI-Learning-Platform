import InstituteEditor from './InstituteEditor.jsx'
import SchoolGroupEditor from './SchoolGroupEditor.jsx'
function getInitials(firstName, lastName) {
  return [firstName, lastName]
    .filter(Boolean)
    .map((part) => String(part).trim().charAt(0).toUpperCase())
    .join('')
    .slice(0, 2)
}

function formatDate(value) {
  if (!value) return null
  const parsed = new Date(value)
  if (Number.isNaN(parsed.getTime())) return null
  return new Intl.DateTimeFormat('en-GB', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  }).format(parsed)
}

function ProfileCard({ title, description, children }) {
  return (
    <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-2xs sm:p-6">
      {(title || description) && (
        <div className="mb-4">
          {title && (
            <h2 className="text-sm font-semibold text-slate-900">{title}</h2>
          )}
          {description && (
            <p className="mt-0.5 text-xs text-slate-500">{description}</p>
          )}
        </div>
      )}
      {children}
    </section>
  )
}

function DetailGrid({ items }) {
  return (
    <dl className="grid grid-cols-1 gap-4 sm:grid-cols-2">
      {items.map((item) => (
        <div key={item.label} className="min-w-0">
          <dt className="text-[11px] font-medium tracking-wide text-slate-400 uppercase">
            {item.label}
          </dt>
          <dd className="mt-1 flex flex-wrap items-center gap-2 text-sm font-medium text-slate-800">
            <span className="break-all">{item.value || 'Not provided'}</span>
            {item.badge && (
              <span
                className={`rounded-md px-2 py-0.5 text-[11px] font-semibold ${item.badge.tone}`}
              >
                {item.badge.label}
              </span>
            )}
          </dd>
        </div>
      ))}
    </dl>
  )
}

function InterestScale({ level }) {
  return (
    <div
      className="flex items-center gap-1"
      aria-label={`Interest level ${level} of 5`}
    >
      {[1, 2, 3, 4, 5].map((step) => (
        <span
          key={step}
          className={`h-1.5 w-3.5 rounded-full ${
            step <= level ? 'bg-brand' : 'bg-slate-200'
          }`}
        />
      ))}
      <span className="ml-1.5 text-xs font-medium text-slate-500">
        {level}/5
      </span>
    </div>
  )
}

/**
 * Displays the authenticated learner's account details, profile type,
 * study preferences, goals, and subject interests.
 */
export default function ProfilePage({ user, session, onSessionUpdate }) {
  const account = session?.user || user || {}
  const profile = session?.profile || null
  const preferences = session?.preferences || null
  const goals = session?.goals || []
  const subjects = session?.subjects || []
  const isTeacher = account.role_code === 'TEACHER'

  const fullName = [account.first_name, account.last_name]
    .filter(Boolean)
    .join(' ')
  const initials = getInitials(account.first_name, account.last_name)
  const joinedLabel = formatDate(account.created_at)

  const accountItems = [
    { label: 'Full name', value: fullName },
    {
      label: 'Username',
      value: account.username ? `@${account.username}` : null,
    },
    {
      label: 'Email address',
      value: account.email,
      badge:
        account.email && account.is_email_verified != null
          ? {
              label: account.is_email_verified ? 'Verified' : 'Unverified',
              tone: account.is_email_verified
                ? 'bg-emerald-50 text-emerald-700'
                : 'bg-amber-50 text-amber-700',
            }
          : null,
    },
    {
      label: 'Phone number',
      value: account.phone_number,
      badge:
        account.phone_number && account.is_phone_verified != null
          ? {
              label: account.is_phone_verified ? 'Verified' : 'Unverified',
              tone: account.is_phone_verified
                ? 'bg-emerald-50 text-emerald-700'
                : 'bg-amber-50 text-amber-700',
            }
          : null,
    },
  ]

  const preferenceItems = [
    ...(!isTeacher ? [{ label: 'Learner category', value: profile?.learner_type_name }] : []),
    { label: 'Preferred language', value: preferences?.language },
    { label: 'Timezone', value: preferences?.timezone },
    { label: 'Date format', value: preferences?.date_format },
  ]

  return (
    <div className="w-full space-y-5 p-5 sm:p-8">
      <div>
        <p className="mb-2 text-[11px] font-semibold tracking-[.16em] text-brand uppercase">
          {isTeacher ? 'Your teaching account' : 'Your learning account'}
        </p>
        <h1 className="font-display text-2xl font-semibold tracking-tight text-slate-900">
          Profile
        </h1>
        <p className="mt-1.5 text-sm leading-relaxed text-slate-500">
          {isTeacher
            ? 'Your account information, teaching details, and preferences.'
            : 'Your account information, learner setup, goals, and subject interests.'}
        </p>
      </div>

      <ProfileCard>
        <div className="flex flex-wrap items-center gap-4">
          <div
            aria-hidden="true"
            className="font-display grid size-14 shrink-0 place-items-center rounded-2xl bg-rose-600 text-lg font-semibold text-white shadow-xs"
          >
            {initials || '?'}
          </div>
          <div className="min-w-0 flex-1">
            <h2 className="font-display truncate text-lg font-semibold text-slate-900">
              {fullName || (isTeacher ? 'Teacher' : 'Learner')}
            </h2>
            {account.username && (
              <p className="truncate text-xs font-medium text-slate-500">
                @{account.username}
              </p>
            )}
            <div className="mt-2.5 flex flex-wrap gap-2">
              {(isTeacher || profile?.learner_type_name) && (
                <span className="rounded-md bg-indigo-50 px-2.5 py-1 text-xs font-medium text-indigo-700">
                  {isTeacher ? 'Teacher' : profile.learner_type_name}
                </span>
              )}
              {profile?.onboarding_completed && (
                <span className="rounded-md bg-emerald-50 px-2.5 py-1 text-xs font-medium text-emerald-700">
                  Onboarding complete
                </span>
              )}
              {joinedLabel && (
                <span className="rounded-md bg-slate-100 px-2.5 py-1 text-xs font-medium text-slate-600">
                  Joined {joinedLabel}
                </span>
              )}
            </div>
          </div>
        </div>
      </ProfileCard>

      {(isTeacher || ['SCHOOL', 'COLLEGE'].includes(profile?.learner_type_code)) && (
        <InstituteEditor institute={profile?.details?.institution} standard={profile?.details?.class} onUpdate={onSessionUpdate} />
      )}
      {!isTeacher && <SchoolGroupEditor session={session} onUpdate={onSessionUpdate} />}
      <ProfileCard title="Account details">
        <DetailGrid items={accountItems} />
      </ProfileCard>

      {isTeacher && (
        <ProfileCard title="Teaching details">
          <DetailGrid items={[
            { label: 'Board of education', value: profile?.details?.board },
            { label: 'Subject taught', value: profile?.details?.subject },
            { label: 'Institute', value: profile?.details?.institution },
          ]} />
        </ProfileCard>
      )}

      <ProfileCard
        title={isTeacher ? 'Preferences' : 'Learning setup'}
        description="Preferences saved during registration and onboarding."
      >
        <DetailGrid items={preferenceItems} />
      </ProfileCard>

      <ProfileCard title="Learning goals">
        {goals.length > 0 ? (
          <div className="flex flex-wrap gap-2">
            {goals.map((goal, index) => (
              <span
                key={goal.id ?? `${goal.name}-${index}`}
                className="rounded-xl border border-slate-200/80 bg-slate-50 px-3 py-1.5 text-xs font-medium text-slate-700"
              >
                {goal.name}
              </span>
            ))}
          </div>
        ) : (
          <p className="text-xs text-slate-500">No learning goals added yet.</p>
        )}
      </ProfileCard>

      {!isTeacher && (
        <ProfileCard title="Subject interests">
          {subjects.length > 0 ? (
            <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
              {subjects.map((subject, index) => (
                <div
                  key={subject.id ?? `${subject.name}-${index}`}
                  className="flex items-center justify-between gap-3 rounded-xl border border-slate-200/80 bg-slate-50/70 px-3.5 py-2.5"
                >
                  <span className="truncate text-xs font-semibold text-slate-800">
                    {subject.name}
                  </span>
                  {subject.interest_level != null && (
                    <InterestScale level={subject.interest_level} />
                  )}
                </div>
              ))}
            </div>
          ) : (
            <p className="text-xs text-slate-500">
              No subject interests added yet.
            </p>
          )}
        </ProfileCard>
      )}
    </div>
  )
}
