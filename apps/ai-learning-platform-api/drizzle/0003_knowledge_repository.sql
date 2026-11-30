CREATE TABLE "curriculum_nodes" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"curriculum_version_id" uuid NOT NULL,
	"parent_id" uuid,
	"node_type" text NOT NULL,
	"title" text NOT NULL,
	"description" text,
	"display_order" integer DEFAULT 0 NOT NULL,
	"source_document_id" uuid,
	"source_page_number" integer
);
--> statement-breakpoint
CREATE TABLE "curriculum_programs" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"name" text NOT NULL,
	"code" text NOT NULL,
	"country_code" varchar(2) DEFAULT 'IN' NOT NULL,
	"state" text,
	"board_type" text,
	"is_active" boolean DEFAULT true NOT NULL,
	CONSTRAINT "curriculum_programs_code_unique" UNIQUE("code")
);
--> statement-breakpoint
CREATE TABLE "curriculum_topic_mappings" (
	"curriculum_node_id" uuid NOT NULL,
	"knowledge_topic_id" uuid NOT NULL,
	"mapping_type" text DEFAULT 'EXACT' NOT NULL,
	"confidence" numeric,
	"reviewed_at" timestamp with time zone,
	CONSTRAINT "curriculum_topic_mappings_curriculum_node_id_knowledge_topic_id_pk" PRIMARY KEY("curriculum_node_id","knowledge_topic_id")
);
--> statement-breakpoint
CREATE TABLE "curriculum_versions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"program_id" uuid NOT NULL,
	"education_level" text DEFAULT 'SCHOOL' NOT NULL,
	"grade" text NOT NULL,
	"academic_year" text NOT NULL,
	"medium" text NOT NULL,
	"version_label" text NOT NULL,
	"source_document_id" uuid,
	"status" text DEFAULT 'DRAFT' NOT NULL,
	"effective_from" text,
	"effective_until" text,
	"approved_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "discovery_results" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"query" text NOT NULL,
	"query_key" varchar(64) NOT NULL,
	"criteria" jsonb NOT NULL,
	"search_provider" text NOT NULL,
	"result_title" text NOT NULL,
	"result_url" text NOT NULL,
	"result_domain" text NOT NULL,
	"result_snippet" text,
	"detected_content_type" text,
	"relevance_score" numeric,
	"credibility_score" numeric,
	"source_id" uuid,
	"verification_status" text DEFAULT 'CANDIDATE' NOT NULL,
	"metadata" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"discovered_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "document_shares" (
	"document_id" uuid NOT NULL,
	"learner_profile_id" uuid NOT NULL,
	CONSTRAINT "document_shares_document_id_learner_profile_id_pk" PRIMARY KEY("document_id","learner_profile_id")
);
--> statement-breakpoint
CREATE TABLE "ingestion_jobs" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"document_id" uuid,
	"discovery_result_id" uuid,
	"requested_by" uuid,
	"kind" text NOT NULL,
	"criteria" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"status" text DEFAULT 'PENDING' NOT NULL,
	"processing_stage" text DEFAULT 'QUEUED' NOT NULL,
	"retry_count" integer DEFAULT 0 NOT NULL,
	"error_message" text,
	"started_at" timestamp with time zone,
	"completed_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "knowledge_chunks" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"document_id" uuid NOT NULL,
	"topic_id" uuid,
	"chunk_content" text NOT NULL,
	"chunk_index" integer NOT NULL,
	"page_number" integer,
	"metadata" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"search_vector" "tsvector" GENERATED ALWAYS AS (to_tsvector('simple', chunk_content)) STORED,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "knowledge_domains" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"name" text NOT NULL,
	"description" text,
	CONSTRAINT "knowledge_domains_name_unique" UNIQUE("name")
);
--> statement-breakpoint
CREATE TABLE "knowledge_reviews" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"document_id" uuid,
	"resource_id" uuid,
	"reviewer_id" uuid,
	"decision" text NOT NULL,
	"notes" text,
	"snapshot" jsonb NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "knowledge_sources" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"name" text NOT NULL,
	"source_url" text NOT NULL,
	"source_type" varchar(40) NOT NULL,
	"provider" text,
	"allowed_hosts" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"board_codes" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"access_mode" text DEFAULT 'LINK_ONLY' NOT NULL,
	"license_name" text,
	"license_url" text,
	"credibility_status" text DEFAULT 'CANDIDATE' NOT NULL,
	"is_active" boolean DEFAULT true NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "knowledge_sources_source_url_unique" UNIQUE("source_url")
);
--> statement-breakpoint
CREATE TABLE "knowledge_subjects" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"domain_id" uuid,
	"name" text NOT NULL,
	"description" text
);
--> statement-breakpoint
CREATE TABLE "knowledge_topic_relations" (
	"source_topic_id" uuid NOT NULL,
	"target_topic_id" uuid NOT NULL,
	"relation_type" text NOT NULL,
	CONSTRAINT "knowledge_topic_relations_source_topic_id_target_topic_id_relation_type_pk" PRIMARY KEY("source_topic_id","target_topic_id","relation_type")
);
--> statement-breakpoint
CREATE TABLE "knowledge_topics" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"subject_id" uuid NOT NULL,
	"parent_topic_id" uuid,
	"canonical_key" text NOT NULL,
	"name" text NOT NULL,
	"description" text,
	"difficulty_level" text,
	"status" text DEFAULT 'APPROVED' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "knowledge_topics_canonical_key_unique" UNIQUE("canonical_key")
);
--> statement-breakpoint
CREATE TABLE "learner_curriculum_enrollments" (
	"learner_profile_id" uuid NOT NULL,
	"curriculum_version_id" uuid NOT NULL,
	"is_primary" boolean DEFAULT false NOT NULL,
	"enrolled_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "learner_curriculum_enrollments_learner_profile_id_curriculum_version_id_pk" PRIMARY KEY("learner_profile_id","curriculum_version_id")
);
--> statement-breakpoint
CREATE TABLE "learner_topic_goals" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"learner_profile_id" uuid NOT NULL,
	"topic_id" uuid NOT NULL,
	"goal_type" text NOT NULL,
	"target_date" text,
	"priority" integer DEFAULT 3 NOT NULL
);
--> statement-breakpoint
CREATE TABLE "learner_topic_progress" (
	"learner_profile_id" uuid NOT NULL,
	"topic_id" uuid NOT NULL,
	"mastery_level" numeric,
	"status" text NOT NULL,
	"last_activity_at" timestamp with time zone,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "learner_topic_progress_learner_profile_id_topic_id_pk" PRIMARY KEY("learner_profile_id","topic_id")
);
--> statement-breakpoint
CREATE TABLE "learning_resources" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"title" text NOT NULL,
	"description" text,
	"resource_type" text NOT NULL,
	"source_document_id" uuid,
	"source_id" uuid,
	"external_url" text,
	"language_code" text,
	"difficulty_level" text,
	"license_name" text,
	"board_code" text,
	"grade" text,
	"academic_year" text,
	"subject" text,
	"is_portal" boolean DEFAULT false NOT NULL,
	"visibility" text DEFAULT 'PRIVATE' NOT NULL,
	"owner_learner_profile_id" uuid,
	"status" text DEFAULT 'DRAFT' NOT NULL,
	"approved_by" uuid,
	"approved_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "learning_resources_visibility_check" CHECK ("learning_resources"."visibility" IN ('GLOBAL','PRIVATE','SHARED') AND ("learning_resources"."visibility" = 'GLOBAL' OR "learning_resources"."owner_learner_profile_id" IS NOT NULL))
);
--> statement-breakpoint
CREATE TABLE "resource_topic_mappings" (
	"resource_id" uuid NOT NULL,
	"topic_id" uuid NOT NULL,
	"relevance_score" numeric,
	CONSTRAINT "resource_topic_mappings_resource_id_topic_id_pk" PRIMARY KEY("resource_id","topic_id")
);
--> statement-breakpoint
CREATE TABLE "source_documents" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"source_id" uuid,
	"title" text NOT NULL,
	"document_type" text NOT NULL,
	"source_url" text,
	"original_filename" text,
	"storage_key" text,
	"mime_type" text,
	"version_label" text,
	"checksum" text,
	"published_at" text,
	"visibility" text DEFAULT 'PRIVATE' NOT NULL,
	"owner_learner_profile_id" uuid,
	"uploaded_by" uuid,
	"status" text DEFAULT 'DRAFT' NOT NULL,
	"extraction" jsonb,
	"classification" jsonb,
	"warnings" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "source_documents_visibility_check" CHECK ("source_documents"."visibility" IN ('GLOBAL','PRIVATE','SHARED') AND ("source_documents"."visibility" = 'GLOBAL' OR "source_documents"."owner_learner_profile_id" IS NOT NULL))
);
--> statement-breakpoint
ALTER TABLE "curriculum_nodes" ADD CONSTRAINT "curriculum_nodes_curriculum_version_id_curriculum_versions_id_fk" FOREIGN KEY ("curriculum_version_id") REFERENCES "public"."curriculum_versions"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "curriculum_nodes" ADD CONSTRAINT "curriculum_nodes_parent_id_curriculum_nodes_id_fk" FOREIGN KEY ("parent_id") REFERENCES "public"."curriculum_nodes"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "curriculum_nodes" ADD CONSTRAINT "curriculum_nodes_source_document_id_source_documents_id_fk" FOREIGN KEY ("source_document_id") REFERENCES "public"."source_documents"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "curriculum_topic_mappings" ADD CONSTRAINT "curriculum_topic_mappings_curriculum_node_id_curriculum_nodes_id_fk" FOREIGN KEY ("curriculum_node_id") REFERENCES "public"."curriculum_nodes"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "curriculum_topic_mappings" ADD CONSTRAINT "curriculum_topic_mappings_knowledge_topic_id_knowledge_topics_id_fk" FOREIGN KEY ("knowledge_topic_id") REFERENCES "public"."knowledge_topics"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "curriculum_versions" ADD CONSTRAINT "curriculum_versions_program_id_curriculum_programs_id_fk" FOREIGN KEY ("program_id") REFERENCES "public"."curriculum_programs"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "curriculum_versions" ADD CONSTRAINT "curriculum_versions_source_document_id_source_documents_id_fk" FOREIGN KEY ("source_document_id") REFERENCES "public"."source_documents"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "discovery_results" ADD CONSTRAINT "discovery_results_source_id_knowledge_sources_id_fk" FOREIGN KEY ("source_id") REFERENCES "public"."knowledge_sources"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "document_shares" ADD CONSTRAINT "document_shares_document_id_source_documents_id_fk" FOREIGN KEY ("document_id") REFERENCES "public"."source_documents"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "document_shares" ADD CONSTRAINT "document_shares_learner_profile_id_learner_profiles_id_fk" FOREIGN KEY ("learner_profile_id") REFERENCES "public"."learner_profiles"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "ingestion_jobs" ADD CONSTRAINT "ingestion_jobs_document_id_source_documents_id_fk" FOREIGN KEY ("document_id") REFERENCES "public"."source_documents"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "ingestion_jobs" ADD CONSTRAINT "ingestion_jobs_discovery_result_id_discovery_results_id_fk" FOREIGN KEY ("discovery_result_id") REFERENCES "public"."discovery_results"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "ingestion_jobs" ADD CONSTRAINT "ingestion_jobs_requested_by_users_id_fk" FOREIGN KEY ("requested_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "knowledge_chunks" ADD CONSTRAINT "knowledge_chunks_document_id_source_documents_id_fk" FOREIGN KEY ("document_id") REFERENCES "public"."source_documents"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "knowledge_chunks" ADD CONSTRAINT "knowledge_chunks_topic_id_knowledge_topics_id_fk" FOREIGN KEY ("topic_id") REFERENCES "public"."knowledge_topics"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "knowledge_reviews" ADD CONSTRAINT "knowledge_reviews_document_id_source_documents_id_fk" FOREIGN KEY ("document_id") REFERENCES "public"."source_documents"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "knowledge_reviews" ADD CONSTRAINT "knowledge_reviews_resource_id_learning_resources_id_fk" FOREIGN KEY ("resource_id") REFERENCES "public"."learning_resources"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "knowledge_reviews" ADD CONSTRAINT "knowledge_reviews_reviewer_id_users_id_fk" FOREIGN KEY ("reviewer_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "knowledge_subjects" ADD CONSTRAINT "knowledge_subjects_domain_id_knowledge_domains_id_fk" FOREIGN KEY ("domain_id") REFERENCES "public"."knowledge_domains"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "knowledge_topic_relations" ADD CONSTRAINT "knowledge_topic_relations_source_topic_id_knowledge_topics_id_fk" FOREIGN KEY ("source_topic_id") REFERENCES "public"."knowledge_topics"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "knowledge_topic_relations" ADD CONSTRAINT "knowledge_topic_relations_target_topic_id_knowledge_topics_id_fk" FOREIGN KEY ("target_topic_id") REFERENCES "public"."knowledge_topics"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "knowledge_topics" ADD CONSTRAINT "knowledge_topics_subject_id_knowledge_subjects_id_fk" FOREIGN KEY ("subject_id") REFERENCES "public"."knowledge_subjects"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "knowledge_topics" ADD CONSTRAINT "knowledge_topics_parent_topic_id_knowledge_topics_id_fk" FOREIGN KEY ("parent_topic_id") REFERENCES "public"."knowledge_topics"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "learner_curriculum_enrollments" ADD CONSTRAINT "learner_curriculum_enrollments_learner_profile_id_learner_profiles_id_fk" FOREIGN KEY ("learner_profile_id") REFERENCES "public"."learner_profiles"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "learner_curriculum_enrollments" ADD CONSTRAINT "learner_curriculum_enrollments_curriculum_version_id_curriculum_versions_id_fk" FOREIGN KEY ("curriculum_version_id") REFERENCES "public"."curriculum_versions"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "learner_topic_goals" ADD CONSTRAINT "learner_topic_goals_learner_profile_id_learner_profiles_id_fk" FOREIGN KEY ("learner_profile_id") REFERENCES "public"."learner_profiles"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "learner_topic_goals" ADD CONSTRAINT "learner_topic_goals_topic_id_knowledge_topics_id_fk" FOREIGN KEY ("topic_id") REFERENCES "public"."knowledge_topics"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "learner_topic_progress" ADD CONSTRAINT "learner_topic_progress_learner_profile_id_learner_profiles_id_fk" FOREIGN KEY ("learner_profile_id") REFERENCES "public"."learner_profiles"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "learner_topic_progress" ADD CONSTRAINT "learner_topic_progress_topic_id_knowledge_topics_id_fk" FOREIGN KEY ("topic_id") REFERENCES "public"."knowledge_topics"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "learning_resources" ADD CONSTRAINT "learning_resources_source_document_id_source_documents_id_fk" FOREIGN KEY ("source_document_id") REFERENCES "public"."source_documents"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "learning_resources" ADD CONSTRAINT "learning_resources_source_id_knowledge_sources_id_fk" FOREIGN KEY ("source_id") REFERENCES "public"."knowledge_sources"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "learning_resources" ADD CONSTRAINT "learning_resources_owner_learner_profile_id_learner_profiles_id_fk" FOREIGN KEY ("owner_learner_profile_id") REFERENCES "public"."learner_profiles"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "learning_resources" ADD CONSTRAINT "learning_resources_approved_by_users_id_fk" FOREIGN KEY ("approved_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "resource_topic_mappings" ADD CONSTRAINT "resource_topic_mappings_resource_id_learning_resources_id_fk" FOREIGN KEY ("resource_id") REFERENCES "public"."learning_resources"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "resource_topic_mappings" ADD CONSTRAINT "resource_topic_mappings_topic_id_knowledge_topics_id_fk" FOREIGN KEY ("topic_id") REFERENCES "public"."knowledge_topics"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "source_documents" ADD CONSTRAINT "source_documents_source_id_knowledge_sources_id_fk" FOREIGN KEY ("source_id") REFERENCES "public"."knowledge_sources"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "source_documents" ADD CONSTRAINT "source_documents_owner_learner_profile_id_learner_profiles_id_fk" FOREIGN KEY ("owner_learner_profile_id") REFERENCES "public"."learner_profiles"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "source_documents" ADD CONSTRAINT "source_documents_uploaded_by_users_id_fk" FOREIGN KEY ("uploaded_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "curriculum_nodes_version_idx" ON "curriculum_nodes" USING btree ("curriculum_version_id");--> statement-breakpoint
CREATE UNIQUE INDEX "curriculum_identity_idx" ON "curriculum_versions" USING btree ("program_id","grade","academic_year","medium","version_label");--> statement-breakpoint
CREATE UNIQUE INDEX "discovery_query_url_idx" ON "discovery_results" USING btree ("query_key","result_url");--> statement-breakpoint
CREATE INDEX "ingestion_pending_idx" ON "ingestion_jobs" USING btree ("status","created_at");--> statement-breakpoint
CREATE UNIQUE INDEX "chunks_document_index_idx" ON "knowledge_chunks" USING btree ("document_id","chunk_index");--> statement-breakpoint
CREATE INDEX "chunks_search_idx" ON "knowledge_chunks" USING gin ("search_vector");--> statement-breakpoint
CREATE UNIQUE INDEX "knowledge_subject_name_idx" ON "knowledge_subjects" USING btree ("domain_id","name");--> statement-breakpoint
CREATE INDEX "resources_curriculum_idx" ON "learning_resources" USING btree ("board_code","grade","academic_year","status");--> statement-breakpoint
CREATE UNIQUE INDEX "resource_official_link_idx" ON "learning_resources" USING btree ("external_url","board_code","grade","academic_year","language_code");--> statement-breakpoint
CREATE INDEX "document_owner_idx" ON "source_documents" USING btree ("owner_learner_profile_id");--> statement-breakpoint
CREATE UNIQUE INDEX "document_storage_idx" ON "source_documents" USING btree ("storage_key");