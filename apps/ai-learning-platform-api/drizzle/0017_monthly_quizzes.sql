ALTER TABLE shared_quizzes ADD COLUMN month date GENERATED ALWAYS AS (date_trunc('month',day::timestamp)::date) STORED;
ALTER TABLE shared_quizzes ADD COLUMN status text NOT NULL DEFAULT 'DRAFT' CHECK(status IN ('DRAFT','PUBLISHED','WITHDRAWN'));
ALTER TABLE shared_quizzes ADD COLUMN opens_at timestamptz NOT NULL DEFAULT now();
-- Legacy automatic daily events must never appear as monthly events.
UPDATE shared_quizzes SET status='WITHDRAWN';
ALTER TABLE quiz_attempts ADD COLUMN month date GENERATED ALWAYS AS (date_trunc('month',day::timestamp)::date) STORED;
ALTER TABLE quiz_attempts ADD COLUMN voided_at timestamptz;
UPDATE quiz_attempts SET voided_at=now(),status=CASE WHEN status='ACTIVE' THEN 'FORFEITED' ELSE status END,end_reason=CASE WHEN status='ACTIVE' THEN 'Quiz withdrawn' ELSE end_reason END;
CREATE UNIQUE INDEX shared_quizzes_published_month ON shared_quizzes(month,cohort_key) WHERE status='PUBLISHED';
CREATE UNIQUE INDEX quiz_attempts_user_month ON quiz_attempts(user_id,month) WHERE voided_at IS NULL;
