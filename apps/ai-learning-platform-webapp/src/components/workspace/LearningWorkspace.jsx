import WorkspaceLayout from './WorkspaceLayout.jsx'
import PagesDropdown from './PagesDropdown.jsx'
import ChatAssistant from '../chat/ChatAssistant.jsx'
import ChatHistoryDropdown from '../chat/ChatHistoryDropdown.jsx'
import { useChatState } from '../chat/useChatState.js'
import HomePage from '../pages/HomePage.jsx'
import { HOME_PAGE, WORKSPACE_PAGES } from '../pages/navItems.js'
import { useState } from 'react'
import SyllabusPage from '../pages/SyllabusPage.jsx'
import AssistantSettings from '../pages/AssistantSettings.jsx'
import ProfilePage from '../pages/ProfilePage.jsx'
import { useAssistantSettings } from '../chat/useAssistantSettings.js'

/**
 * Authenticated single-layout workspace combining the Personal Assistant chat,
 * Pages navbar dropdown, and right-section active page view.
 */
export default function LearningWorkspace({
  user,
  session,
  onSignOut,
  busy,
  error,
}) {
  const configuration = useAssistantSettings()
  const chat = useChatState(configuration)
  const [page, setPage] = useState('home')
  const [revealRight, setRevealRight] = useState(0)
  const navigate = (next) => {
    setPage(next)
    setRevealRight((value) => value + 1)
  }
  const title =
    page === 'settings'
      ? 'Assistant settings'
      : WORKSPACE_PAGES.find((item) => item.id === page)?.label ||
        HOME_PAGE.label

  const leftHeader = (
    <div className="flex min-w-0 items-center gap-1.5">
      <ChatHistoryDropdown
        conversations={chat.conversations}
        activeId={chat.activeId}
        onSelectConversation={chat.selectConversation}
        onNewConversation={chat.startNewConversation}
      />
      <span
        className="mx-0.5 h-4 w-px shrink-0 bg-slate-200"
        aria-hidden="true"
      />
      <PagesDropdown
        pages={WORKSPACE_PAGES}
        activePageId={page}
        onSelectPage={navigate}
      />
    </div>
  )

  return (
    <WorkspaceLayout
      onSignOut={onSignOut}
      busy={busy}
      error={error}
      rightTitle={title}
      revealRight={revealRight}
      leftHeaderRight={
        <button
          type="button"
          aria-label="Assistant settings"
          title="Assistant settings"
          aria-pressed={page === 'settings'}
          onClick={() => navigate('settings')}
          className={`grid size-8 place-items-center rounded-lg transition-colors ${page === 'settings' ? 'bg-indigo-50 text-brand' : 'text-slate-500 hover:bg-slate-100 hover:text-slate-900'}`}
        >
          <svg
            width="18"
            height="18"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.6"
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
              className="grid size-8 place-items-center rounded-lg text-slate-600 hover:bg-slate-100"
              aria-label="Back to Home"
              onClick={() => navigate('home')}
            >
              <svg
                width="18"
                height="18"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.7"
                aria-hidden="true"
              >
                <path d="m10 5-7 7 7 7M3 12h18" />
              </svg>
            </button>
            <span className="text-sm font-semibold text-slate-700">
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
        ) : page === 'syllabus' ? (
          <SyllabusPage />
        ) : page === 'profile' ? (
          <ProfilePage user={user} session={session} />
        ) : (
          <HomePage user={user} onNavigate={navigate} />
        )
      }
    />
  )
}
