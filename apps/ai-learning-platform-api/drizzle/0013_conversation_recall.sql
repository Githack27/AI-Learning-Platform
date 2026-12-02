ALTER TABLE chat_turns ADD COLUMN search_vector tsvector GENERATED ALWAYS AS
 (to_tsvector('english', coalesce(user_content,'') || ' ' || coalesce(assistant_content,''))) STORED;
CREATE INDEX chat_turns_recall_search ON chat_turns USING gin(search_vector) WHERE status='COMPLETE';
CREATE INDEX chat_turns_complete_cursor ON chat_turns(conversation_id,created_at,id) WHERE status='COMPLETE';
ALTER TABLE chat_conversations ADD COLUMN search_vector tsvector GENERATED ALWAYS AS (to_tsvector('english',title)) STORED;
CREATE INDEX chat_conversations_title_search ON chat_conversations USING gin(search_vector);
CREATE TABLE learning_episodes (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
 turn_id uuid NOT NULL REFERENCES chat_turns(id) ON DELETE CASCADE, topic_key text NOT NULL, content jsonb NOT NULL,
 created_at timestamptz NOT NULL DEFAULT now(), UNIQUE(turn_id,topic_key)
);
ALTER TABLE learning_episodes ADD COLUMN search_vector tsvector GENERATED ALWAYS AS (to_tsvector('english',coalesce(content->>'subject','') || ' ' || coalesce(content->>'chapter','') || ' ' || coalesce(content->>'lesson','') || ' ' || coalesce(content->>'summary',''))) STORED;
CREATE INDEX learning_episodes_search ON learning_episodes USING gin(search_vector);
CREATE INDEX learning_episodes_owner_topic ON learning_episodes(user_id,topic_key);
CREATE TABLE conversation_memory_jobs (
 conversation_id uuid PRIMARY KEY REFERENCES chat_conversations(id) ON DELETE CASCADE,
 through_at timestamptz, through_id uuid, segment_offset integer NOT NULL DEFAULT 0, status text NOT NULL DEFAULT 'PENDING', attempts integer NOT NULL DEFAULT 0,
 available_at timestamptz NOT NULL DEFAULT now(), locked_until timestamptz, lease_token uuid
);
CREATE INDEX conversation_memory_jobs_available ON conversation_memory_jobs(status,available_at);
INSERT INTO conversation_memory_jobs(conversation_id) SELECT DISTINCT conversation_id FROM chat_turns WHERE status='COMPLETE';
