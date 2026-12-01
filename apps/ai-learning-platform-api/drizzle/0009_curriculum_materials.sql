CREATE TABLE resource_files (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  resource_id UUID NOT NULL REFERENCES learning_resources(id) ON DELETE CASCADE,
  source_url TEXT NOT NULL,
  position INTEGER NOT NULL CHECK (position > 0),
  title TEXT NOT NULL,
  document_id UUID REFERENCES source_documents(id),
  job_id UUID REFERENCES ingestion_jobs(id),
  status TEXT NOT NULL DEFAULT 'PENDING' CHECK (status IN ('PENDING','PROCESSING','READY','FAILED')),
  error_message TEXT,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE(resource_id, source_url),
  UNIQUE(resource_id, position)
);
--> statement-breakpoint
CREATE INDEX resource_files_document_idx ON resource_files(document_id);
--> statement-breakpoint
CREATE TABLE document_digests (
  document_id UUID PRIMARY KEY REFERENCES source_documents(id) ON DELETE CASCADE,
  checksum TEXT NOT NULL,
  overview TEXT NOT NULL,
  coverage JSONB NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
--> statement-breakpoint
CREATE INDEX document_url_checksum_idx ON source_documents(source_url,checksum) WHERE visibility='GLOBAL';
