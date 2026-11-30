CREATE TABLE "textbook_catalogs" (
	"cache_key" varchar(64) PRIMARY KEY NOT NULL,
	"criteria" jsonb NOT NULL,
	"status" text DEFAULT 'PENDING' NOT NULL,
	"job_id" uuid,
	"resource_count" integer DEFAULT 0 NOT NULL,
	"checked_at" timestamp with time zone,
	"refresh_after" timestamp with time zone,
	"error_message" text,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "learning_resources" ADD COLUMN "metadata" jsonb DEFAULT '{}'::jsonb NOT NULL;--> statement-breakpoint
ALTER TABLE "textbook_catalogs" ADD CONSTRAINT "textbook_catalogs_job_id_ingestion_jobs_id_fk" FOREIGN KEY ("job_id") REFERENCES "public"."ingestion_jobs"("id") ON DELETE no action ON UPDATE no action;