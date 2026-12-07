CREATE TABLE teacher_tasks (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  teacher_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  title varchar(150) NOT NULL,
  instructions text NOT NULL,
  standard_id smallint REFERENCES school_classes(id),
  due_at timestamptz,
  institute_key text,
  published_at timestamptz,
  version integer NOT NULL DEFAULT 1,
  created_at timestamptz NOT NULL DEFAULT now(),
  CHECK (published_at IS NULL OR nullif(institute_key, '') IS NOT NULL)
);
--> statement-breakpoint
CREATE INDEX teacher_tasks_author_idx ON teacher_tasks (teacher_id, created_at DESC);
--> statement-breakpoint
CREATE INDEX teacher_tasks_audience_idx ON teacher_tasks (institute_key, standard_id, published_at DESC);
--> statement-breakpoint
CREATE TABLE teacher_task_submissions (
  task_id uuid NOT NULL REFERENCES teacher_tasks(id) ON DELETE CASCADE,
  student_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  answer text NOT NULL,
  submitted_at timestamptz NOT NULL DEFAULT now(),
  score smallint CHECK (score BETWEEN 0 AND 100),
  feedback text,
  reviewed_at timestamptz,
  PRIMARY KEY (task_id, student_id)
);
