CREATE TABLE "user_roles" (
  "code" varchar(30) PRIMARY KEY NOT NULL,
  "name" varchar(80) NOT NULL
);
--> statement-breakpoint
INSERT INTO "user_roles" ("code", "name") VALUES ('STUDENT', 'Student'), ('TEACHER', 'Teacher');
--> statement-breakpoint
ALTER TABLE "users" ADD COLUMN "role_code" varchar(30) DEFAULT 'STUDENT' NOT NULL;
--> statement-breakpoint
ALTER TABLE "users" ADD CONSTRAINT "users_role_code_user_roles_code_fk"
  FOREIGN KEY ("role_code") REFERENCES "user_roles" ("code");
--> statement-breakpoint
ALTER TABLE "learner_profiles" ALTER COLUMN "learner_type_id" DROP NOT NULL;
--> statement-breakpoint
CREATE TABLE "teacher_details" (
  "learner_profile_id" uuid PRIMARY KEY NOT NULL,
  "education_board_id" smallint NOT NULL,
  "subject_id" smallint NOT NULL,
  "institution_name" varchar(200),
  CONSTRAINT "teacher_details_learner_profile_id_learner_profiles_id_fk"
    FOREIGN KEY ("learner_profile_id") REFERENCES "learner_profiles" ("id") ON DELETE CASCADE,
  CONSTRAINT "teacher_details_education_board_id_education_boards_id_fk"
    FOREIGN KEY ("education_board_id") REFERENCES "education_boards" ("id"),
  CONSTRAINT "teacher_details_subject_id_subjects_id_fk"
    FOREIGN KEY ("subject_id") REFERENCES "subjects" ("id")
);
