import { useState } from 'react'
import { useChallenges } from './useChallenges.js'
import SkillOverviewHero from './progress/SkillOverviewHero.jsx'
import SkillInsightsGrid from './progress/SkillInsightsGrid.jsx'
import ChallengeGrid from './progress/ChallengeGrid.jsx'
import PreviousChallengesSection from './progress/PreviousChallengesSection.jsx'

/**
 * Modular Coding Progress analytics and challenge workbench dashboard backed by
 * real problem, submission, Big-O complexity, and execution telemetry.
 */
export default function CodingProgress({ onOpen }) {
  const { data, error, refresh } = useChallenges()
  const [difficultyFilter, setDifficultyFilter] = useState('All')
  const [refreshing, setRefreshing] = useState(false)

  async function handleRefresh() {
    setRefreshing(true)
    try {
      await refresh()
    } finally {
      setRefreshing(false)
    }
  }

  return (
    <div className="@container flex min-h-full w-full flex-1 flex-col gap-5 p-5 sm:p-7">
      {error && (
        <div
          role="alert"
          className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-rose-200 bg-rose-50 px-4 py-2.5 text-xs text-rose-800"
        >
          <span>{error}</span>
          <button
            type="button"
            onClick={handleRefresh}
            className="font-semibold underline hover:text-rose-950"
          >
            Retry
          </button>
        </div>
      )}

      {!data && !error && (
        <div
          role="status"
          className="space-y-4 rounded-2xl border border-slate-200/85 bg-white p-6"
        >
          <p className="text-sm font-medium text-slate-600">
            Loading your coding progress and skill telemetry…
          </p>
        </div>
      )}

      {data && (
        <>
          <SkillOverviewHero
            metrics={data.metrics}
            items={data.items}
            nextRelease={data.nextRelease}
            pending={data.pending}
            refreshing={refreshing}
            onRefresh={handleRefresh}
          />

          <SkillInsightsGrid
            breakdowns={data.breakdowns}
            recentAttempts={data.recentAttempts}
            activeDifficulty={difficultyFilter}
            onToggleDifficulty={setDifficultyFilter}
            onOpenChallenge={onOpen}
          />

          <ChallengeGrid
            items={data.items}
            nextRelease={data.nextRelease}
            difficultyFilter={difficultyFilter}
            onChangeDifficulty={setDifficultyFilter}
            onOpen={onOpen}
          />

          <PreviousChallengesSection />
        </>
      )}
    </div>
  )
}
