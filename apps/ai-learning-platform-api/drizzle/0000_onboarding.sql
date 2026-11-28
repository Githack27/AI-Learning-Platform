CREATE EXTENSION IF NOT EXISTS citext;
--> statement-breakpoint
CREATE TABLE "college_learner_details" (
	"learner_profile_id" uuid PRIMARY KEY NOT NULL,
	"degree_type_id" smallint NOT NULL,
	"field_of_study_id" smallint NOT NULL,
	"institution_id" uuid,
	"current_year" smallint,
	"start_year" smallint,
	"expected_end_year" smallint,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "college_year_order" CHECK ("college_learner_details"."expected_end_year" >= "college_learner_details"."start_year"),
	CONSTRAINT "college_current_year" CHECK ("college_learner_details"."current_year" > 0)
);
--> statement-breakpoint
CREATE TABLE "degree_fields" (
	"degree_type_id" smallint NOT NULL,
	"field_of_study_id" smallint NOT NULL,
	CONSTRAINT "degree_fields_degree_type_id_field_of_study_id_pk" PRIMARY KEY("degree_type_id","field_of_study_id")
);
--> statement-breakpoint
CREATE TABLE "degree_types" (
	"id" "smallserial" PRIMARY KEY NOT NULL,
	"code" varchar(30) NOT NULL,
	"name" varchar(120) NOT NULL,
	"education_level" varchar(30),
	"is_active" boolean DEFAULT true NOT NULL,
	CONSTRAINT "degree_types_code_unique" UNIQUE("code")
);
--> statement-breakpoint
CREATE TABLE "education_boards" (
	"id" "smallserial" PRIMARY KEY NOT NULL,
	"code" varchar(30) NOT NULL,
	"name" varchar(200) NOT NULL,
	"country_code" char(2) DEFAULT 'IN' NOT NULL,
	"wikidata_id" varchar(30),
	"short_name" varchar(80),
	"is_active" boolean DEFAULT true NOT NULL,
	"synced_at" timestamp with time zone,
	CONSTRAINT "education_boards_code_unique" UNIQUE("code"),
	CONSTRAINT "education_boards_wikidata_id_unique" UNIQUE("wikidata_id")
);
--> statement-breakpoint
CREATE TABLE "experience_ranges" (
	"id" "smallserial" PRIMARY KEY NOT NULL,
	"code" varchar(30) NOT NULL,
	"label" varchar(50) NOT NULL,
	"min_years" smallint NOT NULL,
	"max_years" smallint,
	CONSTRAINT "experience_ranges_code_unique" UNIQUE("code")
);
--> statement-breakpoint
CREATE TABLE "fields_of_study" (
	"id" "smallserial" PRIMARY KEY NOT NULL,
	"code" varchar(50) NOT NULL,
	"name" varchar(150) NOT NULL,
	"parent_id" smallint,
	"is_active" boolean DEFAULT true NOT NULL,
	CONSTRAINT "fields_of_study_code_unique" UNIQUE("code")
);
--> statement-breakpoint
CREATE TABLE "graduate_learner_details" (
	"learner_profile_id" uuid PRIMARY KEY NOT NULL,
	"highest_degree_type_id" smallint NOT NULL,
	"field_of_study_id" smallint NOT NULL,
	"institution_id" uuid,
	"graduation_year" smallint,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "independent_learner_details" (
	"learner_profile_id" uuid PRIMARY KEY NOT NULL,
	"learning_purpose" varchar(300),
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "industries" (
	"id" "smallserial" PRIMARY KEY NOT NULL,
	"code" varchar(60) NOT NULL,
	"name" varchar(120) NOT NULL,
	"is_active" boolean DEFAULT true NOT NULL,
	CONSTRAINT "industries_code_unique" UNIQUE("code")
);
--> statement-breakpoint
CREATE TABLE "institutions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"name" varchar(200) NOT NULL,
	"institution_type" varchar(30) NOT NULL,
	"country_code" char(2) DEFAULT 'IN' NOT NULL,
	"state" varchar(100),
	"city" varchar(100),
	"website" text,
	"is_verified" boolean DEFAULT false NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "job_roles" (
	"id" "smallserial" PRIMARY KEY NOT NULL,
	"industry_id" smallint,
	"name" varchar(120) NOT NULL,
	"is_active" boolean DEFAULT true NOT NULL
);
--> statement-breakpoint
CREATE TABLE "languages" (
	"id" "smallserial" PRIMARY KEY NOT NULL,
	"code" varchar(60) NOT NULL,
	"name" varchar(80) NOT NULL,
	"is_active" boolean DEFAULT true NOT NULL,
	CONSTRAINT "languages_code_unique" UNIQUE("code")
);
--> statement-breakpoint
CREATE TABLE "learner_goals" (
	"learner_profile_id" uuid NOT NULL,
	"learning_goal_id" smallint NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "learner_goals_learner_profile_id_learning_goal_id_pk" PRIMARY KEY("learner_profile_id","learning_goal_id")
);
--> statement-breakpoint
CREATE TABLE "learner_profiles" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"learner_type_id" smallint NOT NULL,
	"profile_completed" boolean DEFAULT false NOT NULL,
	"onboarding_completed" boolean DEFAULT false NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "learner_profiles_user_id_unique" UNIQUE("user_id")
);
--> statement-breakpoint
CREATE TABLE "learner_subjects" (
	"learner_profile_id" uuid NOT NULL,
	"subject_id" smallint NOT NULL,
	"interest_level" smallint,
	CONSTRAINT "learner_subjects_learner_profile_id_subject_id_pk" PRIMARY KEY("learner_profile_id","subject_id"),
	CONSTRAINT "interest_range" CHECK ("learner_subjects"."interest_level" BETWEEN 1 AND 5)
);
--> statement-breakpoint
CREATE TABLE "learner_types" (
	"id" "smallserial" PRIMARY KEY NOT NULL,
	"code" varchar(30) NOT NULL,
	"name" varchar(80) NOT NULL,
	"description" text,
	"is_active" boolean DEFAULT true NOT NULL,
	CONSTRAINT "learner_types_code_unique" UNIQUE("code")
);
--> statement-breakpoint
CREATE TABLE "learning_goals" (
	"id" "smallserial" PRIMARY KEY NOT NULL,
	"code" varchar(60) NOT NULL,
	"name" varchar(120) NOT NULL,
	"is_active" boolean DEFAULT true NOT NULL,
	CONSTRAINT "learning_goals_code_unique" UNIQUE("code")
);
--> statement-breakpoint
CREATE TABLE "professional_learner_details" (
	"learner_profile_id" uuid PRIMARY KEY NOT NULL,
	"industry_id" smallint,
	"job_role_id" smallint,
	"experience_range_id" smallint,
	"organization_name" varchar(200),
	"job_title" varchar(150),
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "school_classes" (
	"id" "smallserial" PRIMARY KEY NOT NULL,
	"code" varchar(20) NOT NULL,
	"name" varchar(50) NOT NULL,
	"sort_order" smallint NOT NULL,
	"is_active" boolean DEFAULT true NOT NULL,
	CONSTRAINT "school_classes_code_unique" UNIQUE("code")
);
--> statement-breakpoint
CREATE TABLE "school_learner_details" (
	"learner_profile_id" uuid PRIMARY KEY NOT NULL,
	"education_board_id" smallint NOT NULL,
	"school_class_id" smallint NOT NULL,
	"institution_id" uuid,
	"academic_start_year" smallint,
	"academic_end_year" smallint,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "school_year_order" CHECK ("school_learner_details"."academic_end_year" >= "school_learner_details"."academic_start_year")
);
--> statement-breakpoint
CREATE TABLE "sessions" (
	"token_hash" varchar(64) PRIMARY KEY NOT NULL,
	"user_id" uuid NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "subjects" (
	"id" "smallserial" PRIMARY KEY NOT NULL,
	"code" varchar(60) NOT NULL,
	"name" varchar(120) NOT NULL,
	"parent_id" smallint,
	"is_active" boolean DEFAULT true NOT NULL,
	CONSTRAINT "subjects_code_unique" UNIQUE("code")
);
--> statement-breakpoint
CREATE TABLE "user_preferences" (
	"learner_profile_id" uuid PRIMARY KEY NOT NULL,
	"preferred_language_id" smallint,
	"timezone" varchar(100) NOT NULL,
	"date_format" varchar(20) DEFAULT 'DD/MM/YYYY' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "users" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"first_name" varchar(100) NOT NULL,
	"last_name" varchar(100),
	"username" "citext" NOT NULL,
	"email" "citext" NOT NULL,
	"phone_number" varchar(20),
	"password_hash" text NOT NULL,
	"is_email_verified" boolean DEFAULT false NOT NULL,
	"is_phone_verified" boolean DEFAULT false NOT NULL,
	"is_active" boolean DEFAULT true NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "users_username_unique" UNIQUE("username"),
	CONSTRAINT "users_email_unique" UNIQUE("email")
);
--> statement-breakpoint
ALTER TABLE "college_learner_details" ADD CONSTRAINT "college_learner_details_learner_profile_id_learner_profiles_id_fk" FOREIGN KEY ("learner_profile_id") REFERENCES "public"."learner_profiles"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "college_learner_details" ADD CONSTRAINT "college_learner_details_degree_type_id_degree_types_id_fk" FOREIGN KEY ("degree_type_id") REFERENCES "public"."degree_types"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "college_learner_details" ADD CONSTRAINT "college_learner_details_field_of_study_id_fields_of_study_id_fk" FOREIGN KEY ("field_of_study_id") REFERENCES "public"."fields_of_study"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "college_learner_details" ADD CONSTRAINT "college_learner_details_institution_id_institutions_id_fk" FOREIGN KEY ("institution_id") REFERENCES "public"."institutions"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "degree_fields" ADD CONSTRAINT "degree_fields_degree_type_id_degree_types_id_fk" FOREIGN KEY ("degree_type_id") REFERENCES "public"."degree_types"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "degree_fields" ADD CONSTRAINT "degree_fields_field_of_study_id_fields_of_study_id_fk" FOREIGN KEY ("field_of_study_id") REFERENCES "public"."fields_of_study"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "fields_of_study" ADD CONSTRAINT "fields_of_study_parent_id_fields_of_study_id_fk" FOREIGN KEY ("parent_id") REFERENCES "public"."fields_of_study"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "graduate_learner_details" ADD CONSTRAINT "graduate_learner_details_learner_profile_id_learner_profiles_id_fk" FOREIGN KEY ("learner_profile_id") REFERENCES "public"."learner_profiles"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "graduate_learner_details" ADD CONSTRAINT "graduate_learner_details_highest_degree_type_id_degree_types_id_fk" FOREIGN KEY ("highest_degree_type_id") REFERENCES "public"."degree_types"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "graduate_learner_details" ADD CONSTRAINT "graduate_learner_details_field_of_study_id_fields_of_study_id_fk" FOREIGN KEY ("field_of_study_id") REFERENCES "public"."fields_of_study"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "graduate_learner_details" ADD CONSTRAINT "graduate_learner_details_institution_id_institutions_id_fk" FOREIGN KEY ("institution_id") REFERENCES "public"."institutions"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "independent_learner_details" ADD CONSTRAINT "independent_learner_details_learner_profile_id_learner_profiles_id_fk" FOREIGN KEY ("learner_profile_id") REFERENCES "public"."learner_profiles"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "job_roles" ADD CONSTRAINT "job_roles_industry_id_industries_id_fk" FOREIGN KEY ("industry_id") REFERENCES "public"."industries"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "learner_goals" ADD CONSTRAINT "learner_goals_learner_profile_id_learner_profiles_id_fk" FOREIGN KEY ("learner_profile_id") REFERENCES "public"."learner_profiles"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "learner_goals" ADD CONSTRAINT "learner_goals_learning_goal_id_learning_goals_id_fk" FOREIGN KEY ("learning_goal_id") REFERENCES "public"."learning_goals"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "learner_profiles" ADD CONSTRAINT "learner_profiles_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "learner_profiles" ADD CONSTRAINT "learner_profiles_learner_type_id_learner_types_id_fk" FOREIGN KEY ("learner_type_id") REFERENCES "public"."learner_types"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "learner_subjects" ADD CONSTRAINT "learner_subjects_learner_profile_id_learner_profiles_id_fk" FOREIGN KEY ("learner_profile_id") REFERENCES "public"."learner_profiles"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "learner_subjects" ADD CONSTRAINT "learner_subjects_subject_id_subjects_id_fk" FOREIGN KEY ("subject_id") REFERENCES "public"."subjects"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "professional_learner_details" ADD CONSTRAINT "professional_learner_details_learner_profile_id_learner_profiles_id_fk" FOREIGN KEY ("learner_profile_id") REFERENCES "public"."learner_profiles"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "professional_learner_details" ADD CONSTRAINT "professional_learner_details_industry_id_industries_id_fk" FOREIGN KEY ("industry_id") REFERENCES "public"."industries"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "professional_learner_details" ADD CONSTRAINT "professional_learner_details_job_role_id_job_roles_id_fk" FOREIGN KEY ("job_role_id") REFERENCES "public"."job_roles"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "professional_learner_details" ADD CONSTRAINT "professional_learner_details_experience_range_id_experience_ranges_id_fk" FOREIGN KEY ("experience_range_id") REFERENCES "public"."experience_ranges"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "school_learner_details" ADD CONSTRAINT "school_learner_details_learner_profile_id_learner_profiles_id_fk" FOREIGN KEY ("learner_profile_id") REFERENCES "public"."learner_profiles"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "school_learner_details" ADD CONSTRAINT "school_learner_details_education_board_id_education_boards_id_fk" FOREIGN KEY ("education_board_id") REFERENCES "public"."education_boards"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "school_learner_details" ADD CONSTRAINT "school_learner_details_school_class_id_school_classes_id_fk" FOREIGN KEY ("school_class_id") REFERENCES "public"."school_classes"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "school_learner_details" ADD CONSTRAINT "school_learner_details_institution_id_institutions_id_fk" FOREIGN KEY ("institution_id") REFERENCES "public"."institutions"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "sessions" ADD CONSTRAINT "sessions_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "subjects" ADD CONSTRAINT "subjects_parent_id_subjects_id_fk" FOREIGN KEY ("parent_id") REFERENCES "public"."subjects"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "user_preferences" ADD CONSTRAINT "user_preferences_learner_profile_id_learner_profiles_id_fk" FOREIGN KEY ("learner_profile_id") REFERENCES "public"."learner_profiles"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "user_preferences" ADD CONSTRAINT "user_preferences_preferred_language_id_languages_id_fk" FOREIGN KEY ("preferred_language_id") REFERENCES "public"."languages"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "institution_search_idx" ON "institutions" USING btree ("institution_type","name");--> statement-breakpoint
CREATE INDEX "session_expiry_idx" ON "sessions" USING btree ("expires_at");--> statement-breakpoint
CREATE INDEX "session_user_idx" ON "sessions" USING btree ("user_id");
