CREATE TABLE school_groups (id smallserial PRIMARY KEY, code varchar(50) NOT NULL UNIQUE, name varchar(160) NOT NULL, is_active boolean NOT NULL DEFAULT true);
CREATE TABLE school_group_subjects (school_group_id smallint NOT NULL REFERENCES school_groups(id), subject_id smallint NOT NULL REFERENCES subjects(id), is_included boolean NOT NULL DEFAULT false, PRIMARY KEY(school_group_id,subject_id));
ALTER TABLE school_learner_details ADD COLUMN school_group_id smallint REFERENCES school_groups(id);
INSERT INTO subjects(code,name) VALUES ('ENGLISH','English'),('MATHEMATICS','Mathematics'),('PHYSICS','Physics'),('CHEMISTRY','Chemistry'),('BIOLOGY','Biology'),('COMPUTER_SCIENCE','Computer Science'),('BOTANY','Botany'),('ZOOLOGY','Zoology'),('ACCOUNTANCY','Accountancy'),('BUSINESS_STUDIES','Business Studies'),('COMMERCE','Commerce'),('ECONOMICS','Economics'),('BUSINESS_MATHEMATICS','Business Mathematics'),('COMPUTER_APPLICATIONS','Computer Applications'),('HISTORY','History'),('GEOGRAPHY','Geography'),('POLITICAL_SCIENCE','Political Science'),('PSYCHOLOGY','Psychology'),('SOCIOLOGY','Sociology'),('TAMIL','Tamil'),('HINDI','Hindi') ON CONFLICT(code) DO NOTHING;
INSERT INTO school_groups(code,name) VALUES ('BIO_MATHS','Biology with Mathematics'),('COMPUTER_MATHS','Computer Science with Mathematics'),('PCM','Mathematics, Physics and Chemistry'),('PURE_SCIENCE','Pure Science (Physics, Chemistry, Biology)'),('BOTANY_ZOOLOGY','Pure Science (Botany and Zoology)'),('COMMERCE','Commerce and Accountancy'),('COMMERCE_MATHS','Commerce with Mathematics'),('COMMERCE_BUSINESS_MATHS','Commerce with Business Mathematics'),('COMMERCE_COMPUTER','Commerce with Computer Applications'),('HUMANITIES','Humanities (History, Geography, Economics, Politics)'),('HUMANITIES_PSYCHOLOGY','Humanities with Psychology and Sociology');
INSERT INTO school_group_subjects SELECT g.id,s.id,s.code IN ('ENGLISH','MATHEMATICS','PHYSICS','CHEMISTRY','BIOLOGY') FROM school_groups g CROSS JOIN subjects s WHERE g.code='BIO_MATHS';
INSERT INTO school_group_subjects SELECT g.id,s.id,s.code IN ('ENGLISH','MATHEMATICS','PHYSICS','CHEMISTRY','COMPUTER_SCIENCE') FROM school_groups g CROSS JOIN subjects s WHERE g.code='COMPUTER_MATHS';
INSERT INTO school_group_subjects SELECT g.id,s.id,s.code IN ('ENGLISH','MATHEMATICS','PHYSICS','CHEMISTRY') FROM school_groups g CROSS JOIN subjects s WHERE g.code='PCM';
INSERT INTO school_group_subjects SELECT g.id,s.id,s.code IN ('ENGLISH','PHYSICS','CHEMISTRY','BIOLOGY') FROM school_groups g CROSS JOIN subjects s WHERE g.code='PURE_SCIENCE';
INSERT INTO school_group_subjects SELECT g.id,s.id,s.code IN ('ENGLISH','PHYSICS','CHEMISTRY','BOTANY','ZOOLOGY') FROM school_groups g CROSS JOIN subjects s WHERE g.code='BOTANY_ZOOLOGY';
INSERT INTO school_group_subjects SELECT g.id,s.id,s.code IN ('ENGLISH','ACCOUNTANCY','BUSINESS_STUDIES','ECONOMICS') FROM school_groups g CROSS JOIN subjects s WHERE g.code='COMMERCE';
INSERT INTO school_group_subjects SELECT g.id,s.id,s.code IN ('ENGLISH','ACCOUNTANCY','BUSINESS_STUDIES','ECONOMICS','MATHEMATICS') FROM school_groups g CROSS JOIN subjects s WHERE g.code='COMMERCE_MATHS';
INSERT INTO school_group_subjects SELECT g.id,s.id,s.code IN ('ENGLISH','ACCOUNTANCY','COMMERCE','ECONOMICS','BUSINESS_MATHEMATICS') FROM school_groups g CROSS JOIN subjects s WHERE g.code='COMMERCE_BUSINESS_MATHS';
INSERT INTO school_group_subjects SELECT g.id,s.id,s.code IN ('ENGLISH','ACCOUNTANCY','COMMERCE','ECONOMICS','COMPUTER_APPLICATIONS') FROM school_groups g CROSS JOIN subjects s WHERE g.code='COMMERCE_COMPUTER';
INSERT INTO school_group_subjects SELECT g.id,s.id,s.code IN ('ENGLISH','HISTORY','GEOGRAPHY','ECONOMICS','POLITICAL_SCIENCE') FROM school_groups g CROSS JOIN subjects s WHERE g.code='HUMANITIES';
INSERT INTO school_group_subjects SELECT g.id,s.id,s.code IN ('ENGLISH','HISTORY','POLITICAL_SCIENCE','PSYCHOLOGY','SOCIOLOGY') FROM school_groups g CROSS JOIN subjects s WHERE g.code='HUMANITIES_PSYCHOLOGY';
UPDATE school_learner_details d SET school_group_id=(SELECT id FROM school_groups WHERE code='COMPUTER_MATHS') FROM learner_profiles p, users u,school_classes c WHERE d.learner_profile_id=p.id AND p.user_id=u.id AND u.is_active AND d.school_class_id=c.id AND c.code IN ('CLASS_11','CLASS_12') AND (SELECT count(*) FROM users WHERE is_active)=1;
CREATE FUNCTION validate_school_group() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 IF EXISTS(SELECT 1 FROM school_classes WHERE id=NEW.school_class_id AND code IN ('CLASS_11','CLASS_12')) THEN
  IF NEW.school_group_id IS NULL OR NOT EXISTS(SELECT 1 FROM school_groups WHERE id=NEW.school_group_id AND is_active) THEN RAISE EXCEPTION 'A subject group is required for Class 11 or 12' USING ERRCODE='23514'; END IF;
 ELSIF NEW.school_group_id IS NOT NULL THEN RAISE EXCEPTION 'Subject groups apply only to Class 11 and 12' USING ERRCODE='23514'; END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER school_group_required BEFORE INSERT OR UPDATE ON school_learner_details FOR EACH ROW EXECUTE FUNCTION validate_school_group();
CREATE TABLE shared_quizzes (
 id uuid PRIMARY KEY, day date NOT NULL, cohort_key text NOT NULL, board_id smallint NOT NULL REFERENCES education_boards(id), class_id smallint NOT NULL REFERENCES school_classes(id), group_id smallint REFERENCES school_groups(id),
 title text NOT NULL, paper_cipher text NOT NULL, question_count integer NOT NULL, duration_seconds integer NOT NULL DEFAULT 900, closes_at timestamptz NOT NULL, created_at timestamptz NOT NULL DEFAULT now(), UNIQUE(day,cohort_key));
CREATE TABLE quiz_attempts (
 id uuid PRIMARY KEY, quiz_id uuid NOT NULL REFERENCES shared_quizzes(id), user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE, day date NOT NULL,
 status text NOT NULL DEFAULT 'ACTIVE' CHECK(status IN ('ACTIVE','SUBMITTED','TIMED_OUT','FORFEITED')),
 access_hash text NOT NULL, session_hash text NOT NULL, question_order jsonb NOT NULL, answers jsonb NOT NULL DEFAULT '{}', seq integer NOT NULL DEFAULT 0,
 started_at timestamptz NOT NULL DEFAULT now(), deadline timestamptz NOT NULL, lease_expires_at timestamptz NOT NULL,
 finished_at timestamptz, points integer NOT NULL DEFAULT 0, correct integer NOT NULL DEFAULT 0, elapsed_ms integer NOT NULL DEFAULT 0,
 end_reason text, published_at timestamptz, UNIQUE(user_id,day), UNIQUE(user_id,quiz_id));
CREATE INDEX quiz_attempts_expiry ON quiz_attempts(lease_expires_at,deadline) WHERE status='ACTIVE';
CREATE INDEX quiz_attempts_publication ON quiz_attempts(finished_at) WHERE status IN ('SUBMITTED','TIMED_OUT') AND published_at IS NULL;
CREATE INDEX quiz_attempts_scores ON quiz_attempts(quiz_id,points DESC,elapsed_ms,user_id DESC) WHERE published_at IS NOT NULL;
CREATE INDEX quiz_attempts_rebuild ON quiz_attempts(quiz_id,user_id) WHERE published_at IS NOT NULL;
