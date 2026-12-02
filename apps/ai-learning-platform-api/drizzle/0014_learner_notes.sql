CREATE TABLE learner_notes (
 id uuid PRIMARY KEY,
 user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
 title text NOT NULL, topic text NOT NULL DEFAULT '',
 format text NOT NULL DEFAULT 'txt' CHECK (format IN ('txt','md')),
 revision uuid NOT NULL, bytes integer NOT NULL CHECK (bytes BETWEEN 0 AND 262144),
 excerpt text NOT NULL DEFAULT '', search_vector tsvector NOT NULL,
 created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX learner_notes_owner_updated ON learner_notes(user_id, updated_at DESC);
CREATE INDEX learner_notes_search ON learner_notes USING gin(search_vector);
