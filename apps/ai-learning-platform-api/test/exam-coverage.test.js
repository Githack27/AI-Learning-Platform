import test from 'node:test'
import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { sql } from 'drizzle-orm'
import { connectDatabase } from '../src/db/client.js'
import {
  generateNextExam,
  queueLearningExams,
} from '../src/exams/generation.js'
import { syllabusCoverage } from '../src/exams/outline.js'

test(
  'publisher chapter inventory gates half and full papers and retries deduplicate them',
  { skip: !process.env.TEST_DATABASE_URL },
  async () => {
    assert.ok(new URL(process.env.TEST_DATABASE_URL).pathname.endsWith('_test'))
    const { db, client } = connectDatabase(process.env.TEST_DATABASE_URL)
    const owner = randomUUID(),
      book = randomUUID(),
      doc = randomUUID(),
      second = randomUUID(),
      turn = { id: randomUUID() }
    const boardCode = 'EXAM_' + owner.slice(0, 8),
      curriculum = {
        boardCode,
        grade: 'CLASS_11',
        startYear: 2026,
        endYear: 2027,
        language: 'English',
      }
    const manifest = [1, 2].map((i) => ({
      url: 'https://example.test/' + book + '/' + i,
    }))
    const progress = { one: { turnId: turn.id } },
      plan = {
        curriculum,
        subject: 'Mathematics',
        chapter: 'Sets',
        topics: [{ id: 'one', title: 'Finite sets' }],
      }
    const chapter = { document_id: doc, plan, progress }
    try {
      // Roll the entire fixture back, including the publisher records.
      const verified = Error('coverage assertions passed')
      await assert.rejects(
        db.transaction(async (tx) => {
          await tx.execute(
            sql`INSERT INTO users(id,first_name,username,email,password_hash) VALUES(${owner},'Exam',${owner},${owner + '@example.test'},'unused')`,
          )
          const [chat] = await tx.execute(
            sql`INSERT INTO chat_conversations(user_id,title) VALUES(${owner},'Session') RETURNING id`,
          )
          await tx.execute(sql`INSERT INTO chat_turns(id,conversation_id,user_content,assistant_content,status,provider,model)
          VALUES(${turn.id},${chat.id},'Answer','Lesson','COMPLETE','openai','fixture')`)
          await tx.execute(sql`INSERT INTO learning_resources(id,title,resource_type,subject,board_code,grade,academic_year,language_code,visibility,status,metadata)
          VALUES(${book},'Volume 1','TEXTBOOK','Mathematics',${boardCode},'11','ANY','English','GLOBAL','APPROVED',
            ${JSON.stringify({ chapters: manifest, bookCode: 'V1', subjectBookCodes: ['V1', 'MISSING'] })}::jsonb)`)
          for (const [i, id] of [doc, second].entries()) {
            await tx.execute(
              sql`INSERT INTO source_documents(id,title,document_type,checksum,visibility) VALUES(${id},'Chapter','TEXTBOOK',${id},'GLOBAL')`,
            )
            await tx.execute(sql`INSERT INTO resource_files(resource_id,source_url,position,title,document_id,status)
            VALUES(${book},${manifest[i].url},${i + 1},'Chapter',${id},'READY')`)
          }
          const complete = async (id) =>
            tx.execute(sql`INSERT INTO learning_chapters(user_id,document_id,source_checksum,plan,progress,completed_at)
          VALUES(${owner},${id},${id},${JSON.stringify({ ...plan, chapter: id === doc ? 'Sets' : 'Probability' })}::jsonb,${JSON.stringify(progress)}::jsonb,now())`)
          const queue = () =>
            queueLearningExams(tx, owner, turn, chapter, curriculum)
          const kinds = async () =>
            (
              await tx.execute(
                sql`SELECT kind FROM learning_exams WHERE user_id=${owner} ORDER BY kind`,
              )
            ).map((r) => r.kind)
          await complete(doc)
          await queue()
          assert.deepEqual(await kinds(), [])
          await tx.execute(
            sql`UPDATE learning_resources SET metadata=jsonb_set(metadata,'{subjectBookCodes}','["V1"]') WHERE id=${book}`,
          )
          await queue()
          await queue()
          assert.deepEqual(await kinds(), ['HALF'])
          await complete(second)
          await queue()
          await queue()
          assert.deepEqual(await kinds(), ['FULL', 'HALF'])
          const [syllabus] =
            await tx.execute(sql`INSERT INTO source_documents(title,document_type,checksum,visibility,extraction)
          VALUES('Course syllabus','SYLLABUS',${randomUUID()},'GLOBAL',${JSON.stringify({ sections: [{ text: 'Mathematics complete portion for class 11. Chapter 1. Sets. Chapter 2. Probability.' }] })}::jsonb) RETURNING id`)
          await tx.execute(sql`INSERT INTO learning_resources(title,resource_type,source_document_id,subject,board_code,grade,academic_year,language_code,visibility,status)
          VALUES('School course','SYLLABUS',${syllabus.id},'Mathematics',${boardCode},'11','2026-27','English','GLOBAL','APPROVED')`)
          const scope = {
            subject: 'Mathematics',
            boardCode,
            gradeNumber: '11',
            year: '2026-27',
            language: 'english',
          }
          const fallback = await syllabusCoverage(
            tx,
            owner,
            scope,
            curriculum,
            {
              call: async () => ({
                value: {
                  complete: true,
                  chapters: [
                    { title: 'Sets', quote: 'Chapter 1. Sets.' },
                    { title: 'Probability', quote: 'Chapter 2. Probability.' },
                  ],
                },
              }),
            },
          )
          assert.equal(fallback.total, 2)
          assert.equal(fallback.completed.length, 2)
          // Exercise the real skill, encryption, and chat notification with a
          // local model response. The surrounding transaction rolls everything back.
          await tx.execute(sql`INSERT INTO assistant_providers(user_id,provider,models)
            VALUES(${owner},'openai','[{"id":"fixture","contextWindow":16384}]')`)
          await tx.execute(sql`INSERT INTO assistant_settings(user_id,selected_provider,selected_model)
            VALUES(${owner},'openai','fixture')`)
          await tx.execute(sql`UPDATE learning_exams SET next_job_at='2000-01-01'
            WHERE user_id=${owner} AND kind='FULL'`)
          process.env.AI_CREDENTIALS_KEY ||= 'a1'.repeat(32)
          await generateNextExam(tx, {
            fetcher: async (url, options) => {
              if (!url.endsWith('/chat/completions'))
                return Response.json({ total_tokens: 250 })
              const input = JSON.parse(
                JSON.parse(options.body).messages[1].content,
              )
              assert.equal(input.milestone, 'FULL')
              assert.equal(input.totalCoveredChapters, 2)
              const value = {
                assign: true,
                title: 'Reasoning paper',
                minutes: 30,
                questions: ['Explain', 'Apply', 'Compare'].map((prompt) => ({
                  prompt,
                  marks: 3,
                  markingGuide: 'Private guide',
                })),
              }
              return Response.json({
                model: 'fixture',
                choices: [
                  {
                    finish_reason: 'stop',
                    message: { content: JSON.stringify(value) },
                  },
                ],
              })
            },
          })
          const [generated] = await tx.execute(
            sql`SELECT status,question_count,paper_cipher FROM learning_exams WHERE user_id=${owner} AND kind='FULL'`,
          )
          assert.equal(generated.status, 'READY')
          assert.equal(generated.question_count, 3)
          assert.ok(!generated.paper_cipher.includes('Private guide'))
          const [message] = await tx.execute(
            sql`SELECT assistant_content FROM chat_turns WHERE id=${turn.id}`,
          )
          assert.match(message.assistant_content, /Open Exams/)
          throw verified
        }),
        (error) => error === verified,
      )
    } finally {
      await client.end()
    }
  },
)
