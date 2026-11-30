-- Reviewed India board catalog, 2026-11-28. Sources: docs/education-boards.md.
-- Preserve all existing IDs and profile references; hide unreviewed imports.
CREATE TEMP TABLE reviewed_indian_boards (code varchar(30) PRIMARY KEY, name varchar(200), short_name varchar(80)) ON COMMIT DROP;
--> statement-breakpoint
INSERT INTO reviewed_indian_boards (code, name, short_name) VALUES
  ('CBSE', 'Central Board of Secondary Education', 'CBSE'),
  ('CISCE', 'Council for the Indian School Certificate Examinations', 'CISCE'),
  ('NIOS', 'National Institute of Open Schooling', 'NIOS'),
  ('MSRVSSB', 'Maharshi Sandipani Rashtriya Veda Sanskrit Shiksha Board', 'MSRVSSB'),
  ('BSB', 'Bhartiya Shiksha Board', 'BSB'),
  ('AP_BSE', 'Board of Secondary Education, Andhra Pradesh', 'BSEAP'),
  ('AP_BIE', 'Board of Intermediate Education, Andhra Pradesh', 'BIEAP'),
  ('AP_OPEN', 'Andhra Pradesh Open School Society', 'APOSS'),
  ('AS_ASSEB_I', 'Assam State School Education Board, Division I (formerly SEBA)', 'ASSEB-I'),
  ('AS_ASSEB_II', 'Assam State School Education Board, Division II (formerly AHSEC)', 'ASSEB-II'),
  ('AS_OPEN', 'Assam State Open School (ASSEB Division II)', 'ASOS'),
  ('BR_BSEB', 'Bihar School Examination Board', 'BSEB'),
  ('BR_MADRASA', 'Bihar State Madrasa Education Board', 'BSMEB'),
  ('BR_SANSKRIT', 'Bihar Sanskrit Shiksha Board', 'BSSB'),
  ('BR_OPEN', 'Bihar Board of Open Schooling and Examination', 'BBOSE'),
  ('CG_CGBSE', 'Chhattisgarh Board of Secondary Education', 'CGBSE'),
  ('CG_OPEN', 'Chhattisgarh State Open School', 'CGSOS'),
  ('CG_SANSKRIT', 'Chhattisgarh Sanskrit Vidyamandalam', 'CGSVM'),
  ('CG_MADARSA', 'Chhattisgarh Madarsa Board', 'CGMB'),
  ('DL_DBSE', 'Delhi Board of School Education', 'DBSE'),
  ('GA_GBSHSE', 'Goa Board of Secondary and Higher Secondary Education', 'GBSHSE'),
  ('GA_TECHNICAL', 'Board of Technical Education, Goa', 'BTE Goa'),
  ('GJ_GSEB', 'Gujarat Secondary and Higher Secondary Education Board', 'GSEB'),
  ('HR_BSEH', 'Board of School Education Haryana', 'BSEH'),
  ('HR_OPEN', 'Haryana Open School (Board of School Education Haryana)', 'HOS'),
  ('HP_HPBOSE', 'Himachal Pradesh Board of School Education', 'HPBOSE'),
  ('HP_OPEN', 'Himachal Pradesh State Open School (HPBOSE)', 'HPSOS'),
  ('JK_JKBOSE', 'Jammu and Kashmir Board of School Education', 'JKBOSE'),
  ('JK_OPEN', 'Jammu and Kashmir State Open School (JKBOSE)', 'JKSOS'),
  ('JH_JAC', 'Jharkhand Academic Council', 'JAC'),
  ('KA_KSEAB', 'Karnataka School Examination and Assessment Board (SSLC / PUC)', 'KSEAB'),
  ('KL_HIGHER', 'Kerala Board of Higher Secondary Education', 'DHSE Kerala'),
  ('KL_VOCATIONAL', 'Kerala Board of Higher Secondary Education (Vocational)', 'VHSE Kerala'),
  ('KL_PUBLIC', 'Kerala Board of Public Examinations', 'KBPE'),
  ('MH_MSBSHSE', 'Maharashtra State Board of Secondary and Higher Secondary Education', 'MSBSHSE'),
  ('MH_OPEN', 'Maharashtra State Board of Open Schooling', 'MSBOS'),
  ('MP_MPBSE', 'Board of Secondary Education, Madhya Pradesh', 'MPBSE'),
  ('MP_SANSKRIT', 'Maharishi Patanjali Sanskrit Sansthan, Madhya Pradesh', 'MPSS'),
  ('MP_OPEN', 'Madhya Pradesh State Open School Education Board', 'MPSOS'),
  ('MP_MADARSA', 'Madhya Pradesh Madarsa Board', 'MPMB'),
  ('MN_BOSEM', 'Board of Secondary Education, Manipur', 'BOSEM'),
  ('MN_COHSEM', 'Council of Higher Secondary Education, Manipur', 'COHSEM'),
  ('ML_MBOSE', 'Meghalaya Board of School Education', 'MBOSE'),
  ('MZ_MBSE', 'Mizoram Board of School Education', 'MBSE'),
  ('NL_NBSE', 'Nagaland Board of School Education', 'NBSE'),
  ('OD_BSE', 'Board of Secondary Education, Odisha', 'BSE Odisha'),
  ('OD_CHSE', 'Council of Higher Secondary Education, Odisha', 'CHSE Odisha'),
  ('OD_MADRASA', 'Odisha State Board of Madrasa Education', 'OSBME'),
  ('PB_PSEB', 'Punjab School Education Board', 'PSEB'),
  ('RJ_BSER', 'Board of Secondary Education, Rajasthan', 'RBSE / BSER'),
  ('RJ_OPEN', 'Rajasthan State Open School', 'RSOS'),
  ('SK_BOSSE', 'Board of Open Schooling and Skill Education, Sikkim', 'BOSSE'),
  ('TG_OPEN', 'Telangana Open School Society', 'TOSS'),
  ('TG_BSE', 'Board of Secondary Education, Telangana', 'BSE Telangana'),
  ('TG_BIE', 'Telangana Board of Intermediate Education', 'TGBIE'),
  ('TN_STATE', 'Tamil Nadu State Common Board of School Education', 'Tamil Nadu State Board'),
  ('TR_TBSE', 'Tripura Board of Secondary Education', 'TBSE'),
  ('UP_UPMSP', 'Board of High School and Intermediate Education, Uttar Pradesh', 'UPMSP'),
  ('UP_SANSKRIT', 'Uttar Pradesh Madhyamik Sanskrit Shiksha Parishad', 'UP Sanskrit Board'),
  ('UP_MADARSA', 'Uttar Pradesh Board of Madarsa Education', 'UP Madarsa Board'),
  ('UK_UBSE', 'Uttarakhand Board of School Education', 'UBSE'),
  ('UK_SANSKRIT', 'Uttarakhand Sanskrit Education Board', 'USEB'),
  ('WB_PRIMARY', 'West Bengal Board of Primary Education', 'WBBPE'),
  ('WB_WBBSE', 'West Bengal Board of Secondary Education', 'WBBSE'),
  ('WB_WBCHSE', 'West Bengal Council of Higher Secondary Education', 'WBCHSE'),
  ('WB_MADRASAH', 'West Bengal Board of Madrasah Education', 'WBBME'),
  ('WB_OPEN', 'West Bengal Council of Rabindra Open Schooling', 'WBCROS'),
  ('WB_VOCATIONAL', 'West Bengal State Council of Technical and Vocational Education and Skill Development', 'WBSCTVESD'),
  ('CAMBRIDGE', 'Cambridge International Education (IGCSE / AS and A Level)', 'Cambridge'),
  ('IB', 'International Baccalaureate', 'IB');
--> statement-breakpoint
UPDATE education_boards AS saved SET name = catalog.name, short_name = catalog.short_name,
  country_code = 'IN', is_active = true, synced_at = TIMESTAMPTZ '2026-11-28 00:00:00+00'
FROM reviewed_indian_boards AS catalog WHERE saved.code = catalog.code;
--> statement-breakpoint
INSERT INTO education_boards (code, name, short_name, country_code, is_active, synced_at)
SELECT catalog.code, catalog.name, catalog.short_name, 'IN', true, TIMESTAMPTZ '2026-11-28 00:00:00+00'
FROM reviewed_indian_boards AS catalog
WHERE NOT EXISTS (SELECT 1 FROM education_boards AS saved WHERE saved.code = catalog.code)
ON CONFLICT (code) DO NOTHING;
--> statement-breakpoint
UPDATE education_boards SET is_active = false
WHERE is_active = true AND code NOT IN (SELECT code FROM reviewed_indian_boards);
