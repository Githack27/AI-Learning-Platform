import { classTaskSummaries } from '../teachers/tasks/service.js'
import { teachingContext } from '../teachers/assistant.js'
import { learningHistory } from './learning-history.js'
import { assessmentContext } from '../assessments/service.js'
import { and, or, eq, ne, inArray, desc, sql } from 'drizzle-orm'
import { z } from 'zod'
import * as k from '../db/knowledge-schema.js'
import { educationBoards } from '../db/schema.js'
import {
  academicYear,
  adminUserAllowed,
  documentAccess,
} from '../knowledge/routes.js'
import { criteriaSchema, resourceTypes } from '../knowledge/contracts.js'
import { getSettings } from './settings.js'
import { dailyPuzzleState } from '../puzzles/service.js'
import { taskOverview, reviewContext } from '../homework/service.js'
import { reviewForContext } from '../homework/format.js'
import { notesContext } from '../notes/service.js'
import { quizOverview } from '../quiz/service.js'
import { codingTutorContext } from '../challenges/service.js'
import { examList } from '../exams/service.js'

// Navigation hints are IDs/filters, never client-supplied page text or identity.
export const workspaceSchema = z
  .object({
    page: z.enum([
      'home',
      'profile',
      'syllabus',
      'settings',
      'daily-puzzle',
      'tasks',
      'assessments',
      'code-editor',
      'coding-progress',
      'notes',
      'quiz',
      'exams',
    ]),
    taskId: z.uuid().optional(),
    noteId: z.uuid().optional(),
    assessmentId: z.uuid().optional(),
    syllabus: criteriaSchema.nullable().optional(),
    syllabusTab: z.enum(['all', ...resourceTypes]).optional(),
    knowledgeAdmin: z.boolean().optional(),
  })
  .strict()

const pages = [
  { id: 'exams', title: 'Exams', content: 'Individual supervised written exams. A monthly paper is optional. Half and full subject coverage trigger compulsory papers. Only published human-reviewed results are available. The student starts the paper and checks their camera in Exams.' },
  {
    id: 'quiz',
    title: 'Quiz',
    content:
      'Quizzes are conducted once per month, independent of learned topics. Only explicitly published quizzes are available; opening Quiz never creates one. Start only from Quiz after accepting rules. Fullscreen, one attempt per month, random question order, no copy/paste; leaving the tab or fullscreen forfeits the attempt. Server grades instantly and publishes rankings as soon as processed with a ten-minute target maximum. Correct answers are private; do not offer quiz help during an active attempt. Choose the required Class 11/12 subject group in Profile.',
  },
  {
    id: 'notes',
    title: 'Notes',
    content:
      'Student-owned plain text notes by default, or Markdown with editable source and rendered preview. Save note or Ctrl+S saves title, topic and raw text as .txt/.md in application storage. Only saved notes are visible to the tutor; browser drafts are not saved notes. Notes are optional study aids, not evidence of mastery.',
  },
  { id: 'coding-progress', title: 'Coding Progress', content: 'Open any active weekly challenge directly in Code Studio. Track attempted and solved problems, submissions and time and space efficiency across weeks.' },
  {
    id: 'code-editor',
    title: 'Code Editor',
    content:
      'Code Studio has language-aware indentation and bracket handling. Check validates syntax and applicable types in the backend. Run compiles/interprets in a dedicated, network-restricted worker; code receives no app credentials. Python checks annotations, JavaScript checks inferred types, HTML/CSS are validated, and SQL runs in an isolated in-memory SQLite database. Program input comes from stdin. Compiler diagnostics link to source lines. Choose Challenges for at least ten weekly coding problems across four difficulty levels. Run samples or Submit for private judging. Ask assistant opens an in-editor chat. Type and send a programming question to get an answer or challenge hint.',
  },
  {
    id: 'assessments',
    title: 'Assessments',
    content:
      'Chapter-end written assessments are created only after all verified chapter topics are learned. Download questions as PDF, write numbered answers on paper (questions need not be copied), and upload one clear scanned PDF. OCR and AI review are provisional; unclear scans require review/rescan. Teacher approval is upcoming.',
  },
  {
    id: 'tasks',
    title: 'Tasks',
    content:
      'Tutor-assigned homework only. Open and submit directly in Tasks; drafts are saved, submitted work is final and graded. Due 24 hours after assignment, hourly overdue reminders while using the app. Pending questions and keys stay private. After submission the tutor can review questions, saved responses, correct answers, worked solutions and feedback to explain mistakes.',
  },
  {
    id: 'daily-puzzle',
    title: 'Daily Puzzle',
    content:
      'One shared daily logic, mathematics, wordplay, science or general-knowledge challenge. Three attempts, two optional hints, explanations after finishing, saved results and streaks. Resets at midnight India time. Available without an AI provider key.',
  },
  {
    id: 'home',
    title: 'Home',
    content:
      'Greeting and workspace tiles. Use the Pages menu to open available pages.',
  },
  {
    id: 'profile',
    title: 'Profile',
    content:
      'Account details, learner setup, preferences, goals, and subject interests.',
  },
  {
    id: 'syllabus',
    title: 'Syllabus',
    content:
      'Board/class/year/language filters, syllabus and textbook cards, chapter PDFs, document summaries, private library. Published materials are shared across learners.',
  },
  {
    id: 'settings',
    title: 'Assistant settings',
    content:
      'Open using the gear at the top right of the left panel. Connect providers, refresh models, select a model, set custom instructions, configure Tavily and private-document retrieval.',
  },
]
const upcoming = ['Meetings']
const total = sql`count(*) over()`
const list = (rows) => ({
  items: rows.map(({ total: _total, ...row }) => row),
  total: Number(rows[0]?.total || 0),
  omitted: Math.max(0, Number(rows[0]?.total || 0) - rows.length),
})
const clip = (value, limit = 240) =>
  typeof value === 'string' ? value.slice(0, limit) : value

function curriculum(session) {
  const details = session.profile.details
  if (session.profile.learner_type_code !== 'SCHOOL' || !details) return null
  const start = details.academic_start_year,
    end = details.academic_end_year
  return {
    country: 'IN',
    educationLevel: 'SCHOOL',
    boardCode: details.board_code,
    board: details.board,
    grade: details.class_code.replace('CLASS_', ''),
    academicYear:
      start && end === start + 1
        ? `${start}-${String(end % 100).padStart(2, '0')}`
        : academicYear(),
    language: session.preferences?.language || 'English',
    subject: '',
    resourceTypes: ['SYLLABUS', 'TEXTBOOK'],
  }
}

async function syllabusPage(db, session, workspace) {
  const savedCriteria = curriculum(session)
  const filter =
    workspace?.page === 'syllabus' && workspace.syllabus
      ? workspace.syllabus
      : savedCriteria
  const empty = { items: [], total: 0, omitted: 0 }
  let resources = empty
  if (filter) {
    // Resolve labels from the database; browser labels cannot assert facts.
    const [board] = await db
      .select({ name: educationBoards.name })
      .from(educationBoards)
      .where(eq(educationBoards.code, filter.boardCode))
      .limit(1)
    const subject = filter.subject.replace(/[\\%_]/g, '\\$&')
    const rows = await db
      .select({
        id: k.learningResources.id,
        title: sql`left(${k.learningResources.title}, 240)`,
        description: sql`left(${k.learningResources.description}, 200)`,
        type: k.learningResources.resource_type,
        subject: k.learningResources.subject,
        portal: k.learningResources.is_portal,
        total,
      })
      .from(k.learningResources)
      .where(
        and(
          eq(k.learningResources.status, 'APPROVED'),
          or(
            eq(k.learningResources.visibility, 'GLOBAL'),
            eq(
              k.learningResources.owner_learner_profile_id,
              session.profile.id,
            ),
          ),
          eq(k.learningResources.board_code, filter.boardCode),
          inArray(k.learningResources.grade, [filter.grade, 'ANY']),
          inArray(k.learningResources.academic_year, [
            filter.academicYear,
            'ANY',
          ]),
          sql`lower(${k.learningResources.language_code}) IN (${filter.language.toLowerCase()}, 'any')`,
          inArray(
            k.learningResources.resource_type,
            workspace?.page === 'syllabus' &&
              workspace.syllabusTab &&
              workspace.syllabusTab !== 'all'
              ? [workspace.syllabusTab]
              : resourceTypes,
          ),
          subject
            ? sql`(${k.learningResources.is_portal} OR ${k.learningResources.subject} ILIKE ${'%' + subject + '%'} OR (${k.learningResources.subject} IS NULL AND ${k.learningResources.title} ILIKE ${'%' + subject + '%'}))`
            : undefined,
        ),
      )
      .orderBy(
        k.learningResources.is_portal,
        desc(k.learningResources.approved_at),
        k.learningResources.id,
      )
      .limit(40)
    resources = list(rows)
    return {
      savedCriteria,
      displayedCriteria: { ...filter, board: board?.name || null },
      resources,
    }
  }
  return {
    savedCriteria,
    displayedCriteria: null,
    resources,
    notice: 'No school curriculum is configured for this learner.',
  }
}

async function privateLibrary(db, profileId) {
  return list(
    await db
      .select({
        id: k.sourceDocuments.id,
        title: sql`left(${k.sourceDocuments.title}, 240)`,
        status: k.sourceDocuments.status,
        visibility: k.sourceDocuments.visibility,
        total,
      })
      .from(k.sourceDocuments)
      .where(
        and(
          eq(k.sourceDocuments.owner_learner_profile_id, profileId),
          ne(k.sourceDocuments.document_type, 'CHAT_ATTACHMENT'),
        ),
      )
      .orderBy(desc(k.sourceDocuments.created_at))
      .limit(30),
  )
}

async function adminPage(db, profileId) {
  const [jobs, documents, sources, discoveries] = await Promise.all([
    db
      .select({
        kind: k.ingestionJobs.kind,
        status: k.ingestionJobs.status,
        stage: k.ingestionJobs.processing_stage,
        createdAt: k.ingestionJobs.created_at,
        total,
      })
      .from(k.ingestionJobs)
      .orderBy(desc(k.ingestionJobs.created_at))
      .limit(15),
    db
      .select({
        id: k.sourceDocuments.id,
        title: sql`left(${k.sourceDocuments.title}, 240)`,
        status: k.sourceDocuments.status,
        visibility: k.sourceDocuments.visibility,
        total,
      })
      .from(k.sourceDocuments)
      .where(
        or(
          eq(k.sourceDocuments.visibility, 'GLOBAL'),
          documentAccess(profileId),
        ),
      )
      .orderBy(desc(k.sourceDocuments.created_at))
      .limit(15),
    db
      .select({
        name: k.knowledgeSources.name,
        status: k.knowledgeSources.credibility_status,
        active: k.knowledgeSources.is_active,
        access: k.knowledgeSources.access_mode,
        total,
      })
      .from(k.knowledgeSources)
      .orderBy(k.knowledgeSources.name)
      .limit(20),
    db
      .select({
        title: sql`left(${k.discoveryResults.result_title}, 240)`,
        status: k.discoveryResults.verification_status,
        domain: k.discoveryResults.result_domain,
        total,
      })
      .from(k.discoveryResults)
      .orderBy(desc(k.discoveryResults.discovered_at))
      .limit(15),
  ])
  return {
    jobs: list(jobs),
    documents: list(documents),
    sources: list(sources),
    discoveries: list(discoveries),
  }
}

export async function applicationContext(
  db,
  session,
  workspace,
  { query = '', previousReviewTaskId } = {},
) {
  if (session.user.role_code === 'TEACHER') {
    const [teaching, notes, syllabus, library, settings] = await Promise.all([
      teachingContext(db, session.user.id),
      notesContext(db, session.user.id, { query, noteId: workspace?.noteId }),
      syllabusPage(db, session, workspace),
      privateLibrary(db, session.profile.id),
      getSettings(db, session.user.id),
    ])
    return {
      readAt: new Date().toISOString(), currentPage: workspace?.page || 'home',
      profile: session, ...teaching, notes, syllabus: { ...syllabus, privateLibrary: library },
      settings: { selectedProvider: settings.provider, selectedModel: settings.model },
    }
  }
  const admin = adminUserAllowed(session.user)
  const [
    settings,
    syllabus,
    library,
    administration,
    dailyPuzzle,
    tasks,
    classTasks,
    homeworkReview,
    assessmentState,
    learned,
    savedNotes,
    quizzes,
    examItems,
    codingChallenges,
  ] = await Promise.all([
    getSettings(db, session.user.id),
    syllabusPage(db, session, workspace),
    privateLibrary(db, session.profile.id),
    admin ? adminPage(db, session.profile.id) : null,
    dailyPuzzleState(db, session.user.id),
    taskOverview(db, session.user.id),
    classTaskSummaries(db, session.user.id),
    workspace?.page === 'tasks' ||
    (workspace?.page !== 'assessments' &&
      !/\b(assessment|coding|code studio|programming challenge)\b/i.test(query) &&
      (/homework|task|submitted|mistake|wrong|my answer|review|grade/i.test(
        query,
      ) ||
        (previousReviewTaskId && query.split(/\s+/).length < 12)))
      ? reviewContext(db, session.user.id, {
          query,
          taskId:
            workspace?.page === 'tasks'
              ? workspace.taskId
              : previousReviewTaskId,
        })
      : null,
    assessmentContext(db, session.user.id, {
      id: workspace?.assessmentId,
      query,
    }),
    learningHistory(db, session.user.id, session, query),
    notesContext(db, session.user.id, {
      query,
      noteId: workspace?.page === 'notes' ? workspace.noteId : undefined,
    }),
    quizOverview(db, session.user.id),
    examList(db, session.user.id, 8),
    codingTutorContext(db, session.user.id),
  ])
  const state = {
    readAt: new Date().toISOString(),
    currentPage: workspace?.page || null,
    currentSection:
      admin && workspace?.page === 'syllabus' && workspace.knowledgeAdmin
        ? 'Knowledge administration'
        : null,
    pages,
    capabilities: {
      readApplicationPages: true,
      modifyApplicationData: false,
      knowledgeAdmin: admin,
    },
    home: {
      availableTiles: [
        'Syllabus',
        'Profile',
        'Daily Puzzle',
        'Tasks',
        'Assessments',
        'Notes',
        'Code Editor',
        'Coding Progress',
        'Quiz',
        'Exams',
      ],
      comingSoon: upcoming,
      chat: 'The left assistant panel stays available on every page. Chat history menu starts or reopens conversations. The composer model picker switches models; the context bar shows LiteLLM usage/spend and offers compaction at the context limit.',
    },
    profile: session,
    dailyPuzzle,
    tasks,
    codingChallenges,
    classTasks,
    assessments: assessmentState,
    exams: examItems.map(({title,subject,kind,status,result})=>({title,subject,kind,status,result})),
    learningHistory: learned,
    notes: savedNotes,
    quizzes,
    homeworkReview: reviewForContext(homeworkReview, query),
    settings: {
      selectedProvider: settings.provider,
      selectedModel: settings.model,
      customInstructionsConfigured: !!settings.customInstructions,
      customInstructionsLocation:
        'The user learning preferences message contains the saved instructions verbatim.',
      tavilyConfigured: settings.tavilyConfigured,
      includePrivateDocuments: settings.includePrivateDocuments,
      supportedProviders: settings.providers,
      connections: settings.connections.map((connection) => ({
        provider: connection.provider,
        keyConfigured: connection.keyConfigured,
        modelsFetchedAt: connection.modelsFetchedAt,
        models: {
          items: connection.models
            .slice(0, 30)
            .map((m) => ({ id: clip(m.id), name: clip(m.name) })),
          total: connection.models.length,
          omitted: Math.max(0, connection.models.length - 30),
        },
      })),
    },
    syllabus: { ...syllabus, privateLibrary: library, administration },
  }
  while (
    JSON.stringify(state).length > 14000 &&
    trimApplicationContext(state)
  ) {}
  return state
}

// Bound large inventories without dropping the account/profile or inventing totals.
// The caller re-counts tokens through LiteLLM after each reduction.
export function trimApplicationContext(context) {
  if (!context) return false
  const lists = [
    context.tasks,
    context.classTasks,
    context.notes,
    context.quizzes,
    ...Object.values(context.learningHistory || {}).filter((value) =>
      Array.isArray(value?.items),
    ),
    context.assessments,
    context.assessments?.chapters,
    context.syllabus.resources,
    context.syllabus.privateLibrary,
    ...(context.settings.connections || []).map((connection) => connection.models),
    ...Object.values(context.syllabus.administration || {}),
  ]
  const largest = lists
    .filter((value) => value?.items.length)
    .sort(
      (left, right) =>
        JSON.stringify(right.items).length - JSON.stringify(left.items).length,
    )[0]
  if (!largest) return false
  largest.items = largest.items.slice(0, Math.floor(largest.items.length / 2))
  if (largest.total == null) largest.hasMore = true
  else largest.omitted = largest.total - largest.items.length
  return true
}
