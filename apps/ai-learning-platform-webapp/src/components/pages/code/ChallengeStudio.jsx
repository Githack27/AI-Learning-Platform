import CodeEditorPage from './CodeEditorPage.jsx'
import { useChallenges } from './useChallenges.js'
export default function ChallengeStudio({ userId, initialProblemId }) {
  const { data, error, refresh } = useChallenges()
  return (
    <CodeEditorPage
      userId={userId}
      initialProblemId={initialProblemId}
      problems={data?.items || []}
      pending={data?.pending}
      onJudged={refresh}
      challengeNotice={
        error ||
        (!data
          ? 'Loading weekly challenges…'
          : !data.items.length
            ? 'Your weekly challenges are being prepared.'
            : '')
      }
    />
  )
}
