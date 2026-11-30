import { eq, sql } from 'drizzle-orm'
import { indianBoards } from '../db/indian-boards.js'
import * as k from '../db/knowledge-schema.js'

// Publisher identities and portals, not board-specific scraping integrations.
export const sourceCatalog = [
  [
    'CBSE Academic',
    'https://cbseacademic.nic.in/curriculum_2027.html',
    ['CBSE'],
    'SYLLABUS',
    '2026-27',
    ['9', '10', '11', '12'],
  ],
  [
    'NCERT Textbooks',
    'https://ncert.nic.in/textbook.php',
    ['CBSE', 'NIOS'],
    'TEXTBOOK',
    null,
    [],
  ],
  [
    'Tamil Nadu Textbook and Educational Services Corporation',
    'https://www.textbookcorp.tn.gov.in/textbook1.php',
    ['TN_STATE'],
    'TEXTBOOK',
    null,
    [],
  ],
  [
    'Tamil Nadu Directorate of Government Examinations',
    'https://www.dge.tn.gov.in/',
    ['TN_STATE'],
    'SYLLABUS',
    null,
    [],
  ],
  ['CISCE', 'https://cisce.org/', ['CISCE'], 'SYLLABUS', null, []],
  [
    'NIOS course materials',
    'https://nios.ac.in/online-course-material.aspx',
    ['NIOS'],
    'TEXTBOOK',
    null,
    [],
  ],
  [
    'Karnataka Textbook Society',
    'https://ktbs.karnataka.gov.in/',
    ['KA_KSEAB'],
    'TEXTBOOK',
    null,
    [],
  ],
  [
    'Karnataka School Examination and Assessment Board',
    'https://kseab.karnataka.gov.in/en',
    ['KA_KSEAB'],
    'SYLLABUS',
    null,
    [],
  ],
  [
    'SCERT Kerala',
    'https://scert.kerala.gov.in/',
    ['KL_PUBLIC', 'KL_HIGHER', 'KL_VOCATIONAL'],
    'TEXTBOOK',
    null,
    [],
  ],
  [
    'Maharashtra Balbharati',
    'https://books.ebalbharati.in/',
    ['MH_MSBSHSE', 'MH_OPEN'],
    'TEXTBOOK',
    null,
    [],
  ],
  [
    'Uttar Pradesh Madhyamik Shiksha Parishad',
    'https://upmsp.edu.in/',
    ['UP_UPMSP'],
    'SYLLABUS',
    null,
    [],
  ],
  [
    'Board of Secondary Education Rajasthan',
    'https://rajeduboard.rajasthan.gov.in/',
    ['RJ_BSER'],
    'SYLLABUS',
    null,
    [],
  ],
  [
    'Board of School Education Haryana',
    'https://bseh.org.in/',
    ['HR_BSEH', 'HR_OPEN'],
    'SYLLABUS',
    null,
    [],
  ],
  [
    'Himachal Pradesh Board of School Education',
    'https://hpbose.org/',
    ['HP_HPBOSE', 'HP_OPEN'],
    'SYLLABUS',
    null,
    [],
  ],
  [
    'Assam State School Education Board',
    'https://asseb.in/',
    ['AS_ASSEB_I', 'AS_ASSEB_II', 'AS_OPEN'],
    'SYLLABUS',
    null,
    [],
  ],
  [
    'Jammu and Kashmir Board of School Education',
    'https://jkbose.nic.in/',
    ['JK_JKBOSE', 'JK_OPEN'],
    'SYLLABUS',
    null,
    [],
  ],
  [
    'Jharkhand Academic Council',
    'https://jac.jharkhand.gov.in/jac/',
    ['JH_JAC'],
    'SYLLABUS',
    null,
    [],
  ],
  [
    'Gujarat Secondary and Higher Secondary Education Board',
    'https://www.gseb.org/',
    ['GJ_GSEB'],
    'SYLLABUS',
    null,
    [],
  ],
  [
    'Punjab School Education Board',
    'https://www.pseb.ac.in/',
    ['PB_PSEB'],
    'SYLLABUS',
    null,
    [],
  ],
  [
    'Madhya Pradesh Board of Secondary Education',
    'https://mpbse.nic.in/',
    ['MP_MPBSE'],
    'SYLLABUS',
    null,
    [],
  ],
  [
    'Chhattisgarh Board of Secondary Education',
    'https://cgbse.nic.in/',
    ['CG_CGBSE'],
    'SYLLABUS',
    null,
    [],
  ],
  [
    'West Bengal Board of Secondary Education',
    'https://wbbse.wb.gov.in/',
    ['WB_WBBSE'],
    'SYLLABUS',
    null,
    [],
  ],
  [
    'West Bengal Council of Higher Secondary Education',
    'https://wbchse.wb.gov.in/',
    ['WB_WBCHSE'],
    'SYLLABUS',
    null,
    [],
  ],
  [
    'Board of Secondary Education Odisha',
    'https://www.bseodisha.ac.in/',
    ['OD_BSE'],
    'SYLLABUS',
    null,
    [],
  ],
  [
    'Council of Higher Secondary Education Odisha',
    'https://chseodisha.nic.in/',
    ['OD_CHSE'],
    'SYLLABUS',
    null,
    [],
  ],
  [
    'Telangana Board of Intermediate Education',
    'https://tgbie.cgg.gov.in/',
    ['TG_BIE'],
    'SYLLABUS',
    null,
    [],
  ],
  [
    'Andhra Pradesh Board of Secondary Education',
    'https://bse.ap.gov.in/',
    ['AP_BSE'],
    'SYLLABUS',
    null,
    [],
  ],
  [
    'Andhra Pradesh Board of Intermediate Education',
    'https://bieap.apcfss.in/',
    ['AP_BIE'],
    'SYLLABUS',
    null,
    [],
  ],
  [
    'International Baccalaureate',
    'https://www.ibo.org/programmes/',
    ['IB'],
    'SYLLABUS',
    null,
    [],
  ],
  [
    'Cambridge International Education',
    'https://www.cambridgeinternational.org/programmes-and-qualifications/',
    ['CAMBRIDGE'],
    'SYLLABUS',
    null,
    [],
  ],
]
export const reviewedLinks = [
  ['Physics', 'Physics_SecP2_2026-27.pdf'],
  ['Mathematics', 'Maths_SecP2_2026-27.pdf'],
  ['Chemistry', 'Chemistry_SecP2_2026-27.pdf'],
  ['English Core', 'English_core_SecP2_2026-27.pdf'],
  ['Computer Science', 'Computer_Science_SecP2_2026-27.pdf'],
  ['Accountancy', 'Accountancy_SecP2_2026-27.pdf'],
  ['Business Studies', 'BusinessStudies_SecP2_2026-27.pdf'],
  ['Economics', 'Economics_SecP2_2026-27.pdf'],
  ['Biology', 'Biology_SecP2_2026-27.pdf'],
].map(([subject, file]) => ({
  subject,
  url: `https://cbseacademic.nic.in/web_material/CurriculumMain27/SecPart2/${file}`,
}))
export async function seedKnowledge(db) {
  await db
    .insert(k.knowledgeDomains)
    .values({
      name: 'General learning',
      description: 'Reusable knowledge independent of curriculum or board.',
    })
    .onConflictDoNothing()
  const [domain] = await db
    .select()
    .from(k.knowledgeDomains)
    .where(eq(k.knowledgeDomains.name, 'General learning'))
  for (const name of [
    'Mathematics',
    'Physics',
    'Chemistry',
    'Biology',
    'English',
    'Computer Science',
    'History',
    'Geography',
    'Economics',
  ])
    await db
      .insert(k.knowledgeSubjects)
      .values({ domain_id: domain.id, name })
      .onConflictDoNothing()
  const programs = await db.select().from(k.curriculumPrograms)
  const existingPrograms = new Set(programs.map((row) => row.code))
  const missing = indianBoards.filter(
    (board) => !existingPrograms.has(board.code),
  )
  if (missing.length)
    await db
      .insert(k.curriculumPrograms)
      .values(
        missing.map((board) => ({
          code: board.code,
          name: board.name,
          board_type: 'SCHOOL',
        })),
      )
      .onConflictDoNothing()
  for (const [name, url, codes, resourceType, year, grades] of sourceCatalog) {
    await db
      .insert(k.knowledgeSources)
      .values({
        name,
        source_url: url,
        source_type: 'OFFICIAL_PUBLISHER',
        allowed_hosts: [new URL(url).hostname.replace(/^www\./, '')],
        board_codes: codes,
        access_mode: 'LINK_ONLY',
        credibility_status: 'VERIFIED',
      })
      .onConflictDoNothing()
    const [source] = await db
      .select()
      .from(k.knowledgeSources)
      .where(eq(k.knowledgeSources.source_url, url))
    for (const code of codes)
      for (const grade of grades.length ? grades : ['ANY']) {
        await db
          .insert(k.learningResources)
          .values({
            title:
              resourceType === 'TEXTBOOK'
                ? `${name} — textbook library`
                : `${name} — syllabus and curriculum`,
            description: year
              ? `Publisher curriculum index for ${year}. Choose your subject on the official website.`
              : 'Official publisher portal. Select your class, medium and edition on the publisher website; an academic-year match has not been asserted.',
            resource_type: resourceType,
            source_id: source.id,
            external_url: url,
            language_code: 'ANY',
            board_code: code,
            grade,
            academic_year: year || 'ANY',
            is_portal: true,
            visibility: 'GLOBAL',
            status: 'APPROVED',
            approved_at: new Date(),
          })
          .onConflictDoNothing()
      }
  }
  const [cbse] = await db
    .select()
    .from(k.knowledgeSources)
    .where(eq(k.knowledgeSources.source_url, sourceCatalog[0][1]))
  for (const link of reviewedLinks)
    for (const grade of ['11', '12']) {
      await db
        .insert(k.learningResources)
        .values({
          title: `${link.subject} — CBSE Class ${grade} syllabus`,
          description:
            'Official CBSE 2026–27 subject curriculum for Classes XI–XII. Read the section for your class; the document contains both years of study.',
          resource_type: 'SYLLABUS',
          source_id: cbse.id,
          external_url: link.url,
          board_code: 'CBSE',
          grade,
          academic_year: '2026-27',
          language_code: 'English',
          subject: link.subject,
          is_portal: false,
          visibility: 'GLOBAL',
          status: 'APPROVED',
          approved_at: new Date('2026-11-29T00:00:00Z'),
        })
        .onConflictDoNothing()
    }
  // Retire old book-selector links: the publisher currently falls back to its home page.
  // Structured publisher resolution replaces these with verified file references.
  await db
    .update(k.learningResources)
    .set({ status: 'REJECTED' })
    .where(
      sql`${k.learningResources.external_url} LIKE 'https://ncert.nic.in/textbook.php?%' AND ${k.learningResources.source_document_id} IS NULL AND ${k.learningResources.metadata}->>'resolver' IS NULL`,
    )
}
