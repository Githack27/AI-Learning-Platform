import WorkspaceLayout from './WorkspaceLayout.jsx'
import PagesDropdown from './PagesDropdown.jsx'
import ChatAssistant from '../chat/ChatAssistant.jsx'
import ChatHistoryDropdown from '../chat/ChatHistoryDropdown.jsx'
import { useChatState } from '../chat/useChatState.js'
import HomePage from '../pages/home/HomePage.jsx'
import {
  HOME_PAGE,
  TEACHER_WORKSPACE_PAGES,
  WORKSPACE_PAGES,
} from '../pages/navItems.js'
import { lazy, Suspense, useCallback, useRef, useState } from 'react'
import SyllabusPage from '../pages/syllabus/SyllabusPage.jsx'
import TasksPage from '../pages/tasks/TasksPage.jsx'
import AssessmentsPage from '../pages/assessments/AssessmentsPage.jsx'
import NotesPage from '../pages/notes/NotesPage.jsx'
import AssistantSettings from '../pages/settings/AssistantSettings.jsx'
import ProfilePage from '../pages/profile/ProfilePage.jsx'
import DailyPuzzlePage from '../pages/puzzle/DailyPuzzlePage.jsx'
import { useAssistantSettings } from '../chat/useAssistantSettings.js'
import HomeworkNotifications from '../pages/tasks/HomeworkNotifications.jsx'
import ClassUpdatesPage from '../pages/teaching/ClassUpdatesPage.jsx'
import TeachingHome from '../teachers/TeachingHome.jsx'
import TeacherTasksPage from '../teachers/tasks/TeacherTasksPage.jsx'
import TeachingPage from '../teachers/TeachingPage.jsx'

const ExamsPage = lazy(() => import('../pages/exams/ExamsPage.jsx'))
const QuizPage = lazy(() => import('../pages/quiz/QuizPage.jsx'))
const ChallengeStudio = lazy(() => import('../pages/code/ChallengeStudio.jsx'))
const CodingProgress = lazy(() => import('../pages/code/CodingProgress.jsx'))
const teachingPages = new Set([
  'tasks',
  'exams',
  'assessments',
  'meetings',
  'announcements',
  'time-table',
])

/**
 * Authenticated single-layout workspace combining the Personal Assistant chat,
 * Pages navbar dropdown, and right-section active page view.
 */
export default function LearningWorkspace({
  user,
  session,
  onSessionUpdate,
  onSignOut,
  busy,
  error,
}) {
  const isTeacher = user.role_code === 'TEACHER'
  const pages = isTeacher ? TEACHER_WORKSPACE_PAGES : WORKSPACE_PAGES
  const teachingDetails = isTeacher ? session?.profile?.details : null
  const [teachingEntries, setTeachingEntries] = useState([])
  const nextEntryId = useRef(1)
  const saveTeachingEntry = (entry) => {
    if (entry.id) {
      setTeachingEntries((entries) =>
        entries.map((item) => (item.id === entry.id ? entry : item)),
      )
    } else {
      const id = nextEntryId.current++
      setTeachingEntries((entries) => [...entries, { ...entry, id }])
    }
  }
  const removeTeachingEntry = (id) => {
    setTeachingEntries((entries) => entries.filter((item) => item.id !== id))
  }
  const configuration = useAssistantSettings()
  const [initialProblemId, setInitialProblemId] = useState('')
  const [page, setPage] = useState('home')
  const [syllabusContext, setSyllabusContext] = useState(null)
  const [taskContext, setTaskContext] = useState(null)
  const [assessmentContext, setAssessmentContext] = useState(null)
  const [noteContext, setNoteContext] = useState(null)
  const reportNoteContext = useCallback(
    (context) => setNoteContext(context),
    [],
  )
  const reportAssessmentContext = useCallback(
    (context) => setAssessmentContext(context),
    [],
  )
  const reportTaskContext = useCallback(
    (context) => setTaskContext(context),
    [],
  )
  const reportSyllabusContext = useCallback(
    (context) => setSyllabusContext(context),
    [],
  )
  const isTeachingPage = isTeacher && teachingPages.has(page)
  const isClassUpdatesPage = page === 'meetings' || page === 'announcements'
  const sharedChatPage = (isTeachingPage && page !== 'tasks') || isClassUpdatesPage ? 'home' : page
  const chat = useChatState(configuration, {
    page: sharedChatPage,
    ...(sharedChatPage === 'syllabus' ? syllabusContext : {}),
    ...(sharedChatPage === 'tasks' ? taskContext : {}),
    ...(sharedChatPage === 'assessments' ? assessmentContext : {}),
    ...(sharedChatPage === 'notes' ? noteContext : {}),
  })
  const [revealRight, setRevealRight] = useState(0)
  const navigate = (next, problemId = '') => {
    if (next !== 'settings' && !pages.some(({ id }) => id === next)) return
    setInitialProblemId(typeof problemId === 'string' ? problemId : '')
    if (next !== page) {
      setSyllabusContext(null)
      setTaskContext(null)
      setAssessmentContext(null)
      setNoteContext(null)
    }
    setPage(next)
    setRevealRight((value) => value + 1)
  }
  const title =
    page === 'settings'
      ? 'Assistant settings'
      : pages.find((item) => item.id === page)?.label ||
        HOME_PAGE.label

  const leftHeader = (
    <div className="flex min-w-0 items-center gap-1.5">
      <ChatHistoryDropdown
        conversations={chat.conversations}
        activeId={chat.activeId}
        busy={chat.busy}
        onSelectConversation={chat.selectConversation}
        onNewConversation={chat.startNewConversation}
        onTogglePin={chat.togglePinConversation}
        onRenameConversation={chat.renameConversation}
        onExportConversation={chat.exportConversation}
        onDeleteConversation={chat.deleteConversation}
        onBulkDeleteConversations={chat.bulkDeleteConversations}
      />
      <span
        className="mx-0.5 h-5 w-px shrink-0 bg-slate-200"
        aria-hidden="true"
      />
      <PagesDropdown
        pages={pages}
        activePageId={page}
        onSelectPage={navigate}
      />
    </div>
  )

  return (
    <>
      {!isTeacher && (
        <HomeworkNotifications onOpenTasks={() => navigate('tasks')} />
      )}
      <WorkspaceLayout
        onSignOut={onSignOut}
        busy={busy}
        error={error}
        rightTitle={title}
        revealRight={revealRight}
        minLeftPx={420}
        minRightPx={360}
        leftHeaderRight={
          <button
            type="button"
            aria-label="Assistant settings"
            title="Assistant settings"
            aria-pressed={page === 'settings'}
            onClick={() => navigate('settings')}
            className={`grid size-8.5 place-items-center rounded-lg transition-colors ${page === 'settings' ? 'bg-indigo-50 text-brand' : 'text-slate-500 hover:bg-slate-100 hover:text-slate-900'}`}
          >
            <svg
              width="20"
              height="20"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.65"
              strokeLinecap="round"
              strokeLinejoin="round"
              aria-hidden="true"
            >
              <path d="m9 3-.6 2.2-1.8 1L4.4 6 3 8.5l1.6 1.7v2.1L3 14l1.4 2.5 2.2-.2 1.8 1L9 20h3l.6-2.7 1.8-1 2.2.2L18 14l-1.6-1.7v-2.1L18 8.5 16.6 6l-2.2.2-1.8-1L12 3Z" />
              <circle cx="10.5" cy="11.5" r="3" />
            </svg>
          </button>
        }
        rightHeader={
          page !== 'home' ? (
            <div className="flex items-center gap-2">
              <button
                type="button"
                className="grid size-8.5 place-items-center rounded-lg text-slate-600 hover:bg-slate-100"
                aria-label="Back to Home"
                onClick={() => navigate('home')}
              >
                <svg
                  width="20"
                  height="20"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="1.75"
                  aria-hidden="true"
                >
                  <path d="m10 5-7 7 7 7M3 12h18" />
                </svg>
              </button>
              <span className="text-[15px] font-semibold text-slate-700">
                {title}
              </span>
            </div>
          ) : null
        }
        leftHeader={leftHeader}
        leftContent={
          <ChatAssistant
            activeConversation={chat.activeConversation}
            draft={chat.draft}
            onDraftChange={chat.setDraft}
            attachments={chat.attachments}
            onAttachFiles={chat.attachFiles}
            onRemoveAttachment={chat.removeAttachment}
            onSubmit={chat.submitMessage}
            inputRef={chat.inputRef}
            onFocusInput={chat.focusInput}
            configuration={configuration}
            onCompact={chat.compact}
            contextLimit={chat.contextLimit}
            busy={chat.busy}
            error={chat.error}
          />
        }
        rightContent={
          page === 'settings' ? (
            configuration.loading ? (
              <p className="p-8 text-sm text-slate-500">
                Loading assistant settings…
              </p>
            ) : (
              <AssistantSettings configuration={configuration} />
            )
          ) : isTeacher && page === 'tasks' ? (
            <TeacherTasksPage institute={teachingDetails?.institution} onProfile={() => navigate('profile')}
              onAsk={() => { chat.setDraft('Create a task about '); chat.focusInput() }} />
          ) : isTeachingPage ? (
            <TeachingPage
              key={page}
              page={page}
              subject={teachingDetails?.subject}
              entries={teachingEntries.filter((entry) => entry.kind === page)}
              onSave={saveTeachingEntry}
              onRemove={removeTeachingEntry}
            />
          ) : page === 'syllabus' ? (
            <SyllabusPage
              onContextChange={reportSyllabusContext}
              teachingDetails={teachingDetails}
            />
          ) : page === 'tasks' ? (
            <TasksPage
              institute={session?.profile?.details?.institution}
              onProfile={['SCHOOL', 'COLLEGE'].includes(session?.profile?.learner_type_code) ? () => navigate('profile') : undefined}
              onContextChange={reportTaskContext}
              onDiscuss={(task) => {
                chat.setDraft(
                  `Review my submitted homework "${task.title}" (${task.id}). Compare each of my answers with the correct reasoning and help me fix my mistakes.`,
                )
                chat.focusInput()
              }}
            />
          ) : page === 'assessments' ? (
            <AssessmentsPage
              onContextChange={reportAssessmentContext}
              onAskAgentRead={(assessment) => {
                chat.setDraft(
                  `Read my submitted PDF assessment "${assessment.title}" (${assessment.id}) and review my work.`,
                )
                chat.focusInput()
              }}
            />
          ) : page === 'exams' ? (
            <Suspense
              fallback={
                <p className="p-8 text-sm text-slate-500">
                  Opening examination hall…
                </p>
              }
            >
              <ExamsPage key={user.id} user={user} />
            </Suspense>
          ) : page === 'quiz' ? (
            <Suspense
              fallback={
                <p className="p-8 text-sm text-slate-500">Loading quiz...</p>
              }
            >
              <QuizPage user={user} onOpenProfile={() => navigate('profile')} />
            </Suspense>
          ) : page === 'coding-progress' ? (
            <Suspense
              fallback={<p className="p-6">Loading coding progress...</p>}
            >
              <CodingProgress onOpen={(id) => navigate('code-editor', id)} />
            </Suspense>
          ) : page === 'code-editor' ? (
            <Suspense
              fallback={
                <p className="p-8 text-sm text-slate-500">
                  Loading Code Studio…
                </p>
              }
            >
              <ChallengeStudio
                key={user.id}
                userId={user.id}
                initialProblemId={initialProblemId}
              />
            </Suspense>
          ) : page === 'notes' ? (
            <NotesPage
              key={user.id}
              userId={user.id}
              onContextChange={reportNoteContext}
            />
          ) : page === 'profile' ? (
            <ProfilePage
              user={user}
              session={session}
              onSessionUpdate={onSessionUpdate}
            />
          ) : page === 'daily-puzzle' ? (
            <DailyPuzzlePage />
          ) : isClassUpdatesPage ? (
            <ClassUpdatesPage key={page} page={page} />
          ) : isTeacher ? (
            <TeachingHome
              user={user}
              details={teachingDetails}
              entries={teachingEntries}
              onNavigate={navigate}
            />
          ) : (
            <HomePage user={user} onNavigate={navigate} />
          )
        }
      />
    </>
  )
}
