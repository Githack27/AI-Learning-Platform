CREATE TABLE homework (
 id UUID PRIMARY KEY DEFAULT gen_random_uuid(), user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
 turn_id UUID UNIQUE REFERENCES chat_turns(id) ON DELETE SET NULL,
 content JSONB NOT NULL, key_cipher TEXT NOT NULL,
 status TEXT NOT NULL DEFAULT 'ready' CHECK(status IN ('ready','draft','grading','submitted')),
 response JSONB NOT NULL DEFAULT '{}', version INTEGER NOT NULL DEFAULT 0,
 score INTEGER CHECK(score BETWEEN 0 AND 100), feedback JSONB, grading_usage JSONB,
 submission_id UUID, grading_started_at TIMESTAMPTZ, submitted_at TIMESTAMPTZ,
 created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(), due_at TIMESTAMPTZ NOT NULL, notified_at TIMESTAMPTZ
);
--> statement-breakpoint
CREATE INDEX homework_owner_created ON homework(user_id, created_at);
CREATE INDEX homework_owner_due ON homework(user_id, due_at);
--> statement-breakpoint
CREATE TABLE homework_jobs (
 turn_id UUID PRIMARY KEY REFERENCES chat_turns(id) ON DELETE CASCADE,
 status TEXT NOT NULL DEFAULT 'PENDING', attempts INTEGER NOT NULL DEFAULT 0,
 available_at TIMESTAMPTZ NOT NULL DEFAULT NOW(), locked_until TIMESTAMPTZ, lease_token UUID
);
CREATE INDEX homework_jobs_available ON homework_jobs(status, available_at);
--> statement-breakpoint
CREATE TABLE homework_reminders (user_id UUID PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE, last_at TIMESTAMPTZ);
