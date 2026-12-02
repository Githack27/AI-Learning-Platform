CREATE TABLE daily_puzzles (
  day DATE PRIMARY KEY,
  content JSONB NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
--> statement-breakpoint
CREATE TABLE daily_puzzle_progress (
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  day DATE NOT NULL REFERENCES daily_puzzles(day),
  status TEXT NOT NULL DEFAULT 'IN_PROGRESS',
  attempts SMALLINT NOT NULL DEFAULT 0,
  hints_used SMALLINT NOT NULL DEFAULT 0,
  last_answer TEXT,
  actions JSONB NOT NULL DEFAULT '[]'::jsonb,
  completed_at TIMESTAMPTZ,
  PRIMARY KEY (user_id, day),
  CONSTRAINT puzzle_progress_status CHECK (status IN ('IN_PROGRESS', 'SOLVED', 'REVEALED', 'EXHAUSTED')),
  CONSTRAINT puzzle_progress_attempts CHECK (attempts BETWEEN 0 AND 3),
  CONSTRAINT puzzle_progress_hints CHECK (hints_used BETWEEN 0 AND 2)
);
