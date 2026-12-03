CREATE TABLE learning_exams (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  milestone_key text NOT NULL,
  kind text NOT NULL CHECK (kind IN ('MONTHLY','HALF','FULL')),
  subject text NOT NULL,
  turn_id uuid REFERENCES chat_turns(id) ON DELETE SET NULL,
  coverage jsonb NOT NULL,
  status text NOT NULL DEFAULT 'GENERATING' CHECK (status IN ('GENERATING','DECLINED','READY','ACTIVE','SUBMITTED','FAILED','PUBLISHED')),
  title text, minutes integer, question_count integer, paper_cipher text,
  next_job_at timestamptz, job_token uuid, retries integer NOT NULL DEFAULT 0,
  session_hash text, access_hash text, deadline timestamptz, camera_until timestamptz,
  last_frame_hash text, camera_seq integer NOT NULL DEFAULT 0, signal text, signal_since timestamptz,
  answers_cipher text, answer_seq integer NOT NULL DEFAULT 0,
  warnings integer NOT NULL DEFAULT 0 CHECK (warnings BETWEEN 0 AND 3),
  incidents jsonb NOT NULL DEFAULT '[]', last_warning_at timestamptz,
  end_reason text, finished_at timestamptz,
  result jsonb, published_at timestamptz, created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE(user_id, milestone_key),
  CHECK (status <> 'PUBLISHED' OR (result IS NOT NULL AND published_at IS NOT NULL))
);
CREATE INDEX exam_owner_listing ON learning_exams(user_id, created_at DESC);
CREATE UNIQUE INDEX exam_one_active ON learning_exams(user_id) WHERE status='ACTIVE';
CREATE INDEX exam_due_generation ON learning_exams(next_job_at) WHERE status='GENERATING';
CREATE INDEX exam_active_expiry ON learning_exams(camera_until,deadline) WHERE status='ACTIVE';
