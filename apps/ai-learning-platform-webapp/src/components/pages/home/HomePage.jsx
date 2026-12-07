import { useLeaderboard } from '../quiz/useLeaderboard.js'
import { useState } from 'react'
import TileCard from '../../ui/TileCard.jsx'
import { TILE_NAV_ITEMS } from '../navItems.js'
import {
  ActivityTracker,
  DailyPuzzleBanner,
  HomeWorkspaceSections,
  QuizLeaderboardBanner,
} from './HomeDashboardSections.jsx'
import { useHomeDashboard } from './useHomeDashboard.js'

function formatGreetingDate(date) {
  const parts = new Intl.DateTimeFormat('en-GB', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
  }).formatToParts(date)

  const weekday = parts.find((part) => part.type === 'weekday').value
  const day = parts.find((part) => part.type === 'day').value
  const month = parts.find((part) => part.type === 'month').value

  return `${weekday} ${day} ${month}`.toUpperCase()
}

function formatIsoDate(date) {
  const year = date.getFullYear()
  const month = String(date.getMonth() + 1).padStart(2, '0')
  const day = String(date.getDate()).padStart(2, '0')
  return `${year}-${month}-${day}`
}

function NavTileIcon({ name }) {
  const paths = {
    syllabus: (
      <>
        <path d="M12 6.5c-2.3-1.8-5-2-7.5-2v13c2.5 0 5.2.2 7.5 2 2.3-1.8 5-2 7.5-2v-13c-2.5 0-5.2.2-7.5 2Z" />
        <path d="M12 6.5v13" />
        <path d="M7.5 9.2h2M7.5 12.2h2M14.5 9.2h2M14.5 12.2h2" />
      </>
    ),
    tasks: (
      <>
        <rect x="5" y="4" width="14" height="16" rx="2.5" />
        <path d="M9 4.5h6" />
        <path d="m8.5 11 2 2 4.5-4.5" />
        <path d="M8.5 16h7" />
      </>
    ),
    exams: (
      <>
        <path d="m3 9 9-4.5L21 9l-9 4.5L3 9Z" />
        <path d="M7 11.2v5.3c0 1.4 2.2 2.5 5 2.5s5-1.1 5-2.5v-5.3" />
        <path d="M21 9v6" />
      </>
    ),
    puzzle: (
      <path d="M10 4a2 2 0 1 1 4 0v1h3.5A1.5 1.5 0 0 1 19 6.5V10h1a2 2 0 1 1 0 4h-1v3.5a1.5 1.5 0 0 1-1.5 1.5H14v-1a2 2 0 1 0-4 0v1H6.5A1.5 1.5 0 0 1 5 17.5V14H4a2 2 0 1 1 0-4h1V6.5A1.5 1.5 0 0 1 6.5 5H10V4Z" />
    ),
    quiz: <path d="M13 3 5.5 13.5H12L11 21l7.5-10.5H12L13 3Z" />,
    assessments: (
      <>
        <path d="M5 19V11M10 19V7M15 19v-5M20 19V5" />
      </>
    ),
    code: (
      <>
        <path d="m8 8-4 4 4 4" />
        <path d="m16 8 4 4-4 4" />
        <path d="m13.5 6-3 12" />
      </>
    ),
    notes: (
      <>
        <path d="M14 4H6.5A1.5 1.5 0 0 0 5 5.5v13A1.5 1.5 0 0 0 6.5 20h11a1.5 1.5 0 0 0 1.5-1.5V9l-5-5Z" />
        <path d="M14 4v5h5" />
        <path d="M8.5 13h7M8.5 16.5h4.5" />
      </>
    ),
    meetings: (
      <>
        <rect x="3.5" y="6.5" width="12.5" height="11" rx="2" />
        <path d="m16 10 4.5-2.5v9L16 14v-4Z" />
      </>
    ),
    announcements: (
      <>
        <path d="m3 10.5 16-5v13L3 13.5v-3Z" />
        <path d="M7 14.7v2.8a1.8 1.8 0 0 0 3.6.2l.4-1.6" />
      </>
    ),
    'time-table': (
      <>
        <rect x="4" y="5.5" width="16" height="14.5" rx="2" />
        <path d="M8 4v3M16 4v3M4 10h16M8 14h2M14 14h2M8 17h2" />
      </>
    ),
    profile: (
      <>
        <circle cx="12" cy="8.5" r="3.5" />
        <path d="M5.5 19.5c1.3-3 3.8-4.5 6.5-4.5s5.2 1.5 6.5 4.5" />
      </>
    ),
  }

  return (
    <svg
      width="23"
      height="23"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.75"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      {paths[name]}
    </svg>
  )
}

export function WorkspaceTiles({ items, onNavigate }) {
  return (
    <section aria-label="Workspace tiles" className="@container w-full">
      <div className="grid grid-cols-2 justify-items-center gap-4 @md:grid-cols-4 @md:gap-5 @2xl:grid-cols-[repeat(auto-fit,minmax(min(100%,118px),1fr))]">
        {items.map((item) => (
          <TileCard
            key={item.id}
            title={item.label}
            onClick={() => onNavigate?.(item.id)}
            iconBg={item.iconBg}
            icon={<NavTileIcon name={item.icon} />}
          />
        ))}
      </div>
    </section>
  )
}

/**
 * Authenticated Home dashboard displaying greeting, non-card weekly cadence track,
 * conditional active daily puzzle banner, responsive workspace tiles, and unified
 * global quiz leaderboard + meetings + pending assistant prompts panel.
 */
export default function HomePage({
  user,
  onNavigate,
  dailyPuzzleActive,
  activity,
  leaderboard = null,
  upcomingMeetings = [],
  pendingReplies = [],
}) {
  const [today] = useState(() => new Date())
  const live = useHomeDashboard(user.id)
  const { board: quizBoard } = useLeaderboard(live.quizId)

  return (
    <div className="@container flex min-h-full w-full flex-1 flex-col gap-5 p-4 sm:p-6 @4xl:p-8">
      <div className="flex flex-col gap-4 @3xl:flex-row @3xl:items-center @3xl:justify-between">
        <div>
          <time
            dateTime={formatIsoDate(today)}
            className="mb-1 block text-xs font-semibold tracking-[0.05em] text-sky-700 uppercase"
          >
            {formatGreetingDate(today)}
          </time>
          <h1 className="font-display m-0 text-[clamp(1.35rem,2vw,1.7rem)] leading-snug font-semibold tracking-tight text-slate-900">
            Good morning {user.first_name} {user.last_name}
          </h1>
        </div>

        <ActivityTracker
          activity={activity ?? live.activity}
          onNavigate={onNavigate}
        />
      </div>

      <DailyPuzzleBanner
        visible={dailyPuzzleActive ?? live.puzzleActive}
        onOpenPuzzle={() => onNavigate?.('daily-puzzle')}
      />

      <WorkspaceTiles items={TILE_NAV_ITEMS} onNavigate={onNavigate} />

      <div className="flex flex-col gap-4">
        {(live.quizId || leaderboard) && (
          <QuizLeaderboardBanner
            leaderboard={
              leaderboard ||
              (quizBoard
                ? {
                    ...quizBoard,
                    userRank: quizBoard.yourRank,
                    entries: quizBoard.entries.map((row) => ({
                      ...row,
                      label: `${row.name} - ${row.points}`,
                    })),
                  }
                : null)
            }
          />
        )}

        <HomeWorkspaceSections
          userId={user.id}
          pendingTasks={live.pendingTasks}
          pendingTaskCount={live.pendingTaskCount}
          pendingAssessments={live.pendingAssessments}
          unsavedNote={live.unsavedNote}
          upcomingMeetings={upcomingMeetings}
          pendingReplies={pendingReplies}
          onOpenTasks={() => onNavigate?.('tasks')}
          onOpenAssessments={() => onNavigate?.('assessments')}
          onOpenNotes={() => onNavigate?.('notes')}
          onOpenMeetings={() => onNavigate?.('meetings')}
        />
      </div>
    </div>
  )
}
