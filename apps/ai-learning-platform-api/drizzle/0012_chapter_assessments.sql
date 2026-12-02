CREATE TABLE learning_chapters (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
 document_id uuid NOT NULL REFERENCES source_documents(id), source_checksum text NOT NULL,
 plan jsonb NOT NULL, progress jsonb NOT NULL DEFAULT '{}', completed_at timestamptz, created_at timestamptz NOT NULL DEFAULT now(),
 UNIQUE(user_id, document_id, source_checksum)
);
CREATE TABLE assessments (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
 chapter_id uuid NOT NULL UNIQUE REFERENCES learning_chapters(id), turn_id uuid REFERENCES chat_turns(id) ON DELETE SET NULL,
 content jsonb NOT NULL, key_cipher text NOT NULL, opened_at timestamptz, due_at timestamptz NOT NULL, created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX assessment_owner_created ON assessments(user_id, created_at);
CREATE TABLE assessment_submissions (
 id uuid PRIMARY KEY, assessment_id uuid NOT NULL REFERENCES assessments(id) ON DELETE CASCADE,
 status text NOT NULL DEFAULT 'queued' CHECK (status IN ('queued','processing','reviewed','needs_review','failed')),
 attempt integer NOT NULL CHECK(attempt BETWEEN 1 AND 3), filename text NOT NULL, byte_size integer NOT NULL CHECK(byte_size BETWEEN 1 AND 26214400),
 checksum text NOT NULL, storage_key text NOT NULL, transcript_cipher text, result jsonb, error text,
 created_at timestamptz NOT NULL DEFAULT now(), reviewed_at timestamptz, UNIQUE(assessment_id, attempt)
);
CREATE TABLE assessment_jobs (
 id uuid PRIMARY KEY, kind text NOT NULL CHECK(kind IN ('TRACK','GRADE')), status text NOT NULL DEFAULT 'PENDING',
 attempts integer NOT NULL DEFAULT 0, available_at timestamptz NOT NULL DEFAULT now(), locked_until timestamptz, lease_token uuid
);
CREATE INDEX assessment_job_available ON assessment_jobs(status, available_at);
