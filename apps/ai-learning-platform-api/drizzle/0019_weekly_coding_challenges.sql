CREATE TABLE coding_schedules (
  user_id uuid PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  next_due timestamptz NOT NULL DEFAULT now(),
  available_at timestamptz NOT NULL DEFAULT now(), lease_token uuid,
  failures integer NOT NULL DEFAULT 0, published boolean NOT NULL DEFAULT false
);
CREATE INDEX coding_schedule_due ON coding_schedules(available_at,next_due);

CREATE TABLE coding_challenges (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  starts_at timestamptz NOT NULL, ends_at timestamptz NOT NULL CHECK(ends_at>starts_at),
  level smallint NOT NULL CHECK(level BETWEEN 0 AND 3), family text NOT NULL,
  public_problem jsonb NOT NULL, private_cipher text NOT NULL,
  UNIQUE(user_id,starts_at,level), UNIQUE(id,user_id)
);
CREATE TABLE coding_attempts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), user_id uuid NOT NULL,
  challenge_id uuid NOT NULL, request_id uuid NOT NULL, mode text NOT NULL CHECK(mode IN ('run','submit')),
  language text NOT NULL, source_cipher text, state text NOT NULL DEFAULT 'queued'
    CHECK(state IN ('queued','working','done','error')),
  available_at timestamptz NOT NULL DEFAULT now(), lease_token uuid, failures integer NOT NULL DEFAULT 0,
  evidence jsonb, result jsonb, created_at timestamptz NOT NULL DEFAULT now(),
  FOREIGN KEY (challenge_id,user_id) REFERENCES coding_challenges(id,user_id) ON DELETE CASCADE,
  UNIQUE(user_id,request_id)
);
CREATE UNIQUE INDEX coding_one_pending ON coding_attempts(user_id) WHERE state IN ('queued','working');
CREATE INDEX coding_attempt_due ON coding_attempts(available_at) WHERE state IN ('queued','working');
CREATE INDEX coding_attempt_history ON coding_attempts(user_id,challenge_id,created_at DESC);
CREATE TABLE coding_progress (
  user_id uuid NOT NULL, challenge_id uuid NOT NULL, runs integer NOT NULL DEFAULT 0,
  submissions integer NOT NULL DEFAULT 0, solved boolean NOT NULL DEFAULT false,
  best_score smallint NOT NULL DEFAULT 0, best_time_points smallint NOT NULL DEFAULT 0,
  best_space_points smallint NOT NULL DEFAULT 0, updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY(user_id,challenge_id),
  FOREIGN KEY (challenge_id,user_id) REFERENCES coding_challenges(id,user_id) ON DELETE CASCADE
);
