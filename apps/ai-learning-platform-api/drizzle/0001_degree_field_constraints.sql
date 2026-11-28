ALTER TABLE "college_learner_details" ADD CONSTRAINT "college_degree_field_fk" FOREIGN KEY ("degree_type_id","field_of_study_id") REFERENCES "public"."degree_fields"("degree_type_id","field_of_study_id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "graduate_learner_details" ADD CONSTRAINT "graduate_degree_field_fk" FOREIGN KEY ("highest_degree_type_id","field_of_study_id") REFERENCES "public"."degree_fields"("degree_type_id","field_of_study_id") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
CREATE FUNCTION set_updated_at() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  NEW.updated_at = NOW();
  RETURN NEW;
END;
$$;
--> statement-breakpoint
DO $$
DECLARE row RECORD;
BEGIN
  FOR row IN SELECT table_name FROM information_schema.columns
    WHERE table_schema = 'public' AND column_name = 'updated_at'
  LOOP
    EXECUTE format('CREATE TRIGGER touch_updated_at BEFORE UPDATE ON %I FOR EACH ROW EXECUTE FUNCTION set_updated_at()', row.table_name);
  END LOOP;
END;
$$;
