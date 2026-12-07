ALTER TABLE teacher_tasks
  ADD COLUMN max_marks smallint NOT NULL DEFAULT 100
  CONSTRAINT teacher_tasks_max_marks_check CHECK (max_marks > 0);
--> statement-breakpoint
ALTER TABLE teacher_task_submissions
  DROP CONSTRAINT teacher_task_submissions_score_check,
  ADD CONSTRAINT teacher_task_submissions_score_check CHECK (score >= 0);
--> statement-breakpoint
CREATE FUNCTION check_teacher_task_score() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM teacher_tasks
    WHERE id = NEW.task_id AND published_at IS NOT NULL AND NEW.score <= max_marks
  ) THEN
    RAISE EXCEPTION 'Score exceeds the published task maximum or the task is unavailable'
      USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END;
$$;
--> statement-breakpoint
CREATE TRIGGER check_teacher_task_score BEFORE INSERT OR UPDATE OF task_id, score
  ON teacher_task_submissions FOR EACH ROW WHEN (NEW.score IS NOT NULL)
  EXECUTE FUNCTION check_teacher_task_score();
--> statement-breakpoint
CREATE FUNCTION keep_published_task_marks() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'Maximum marks are fixed at publication' USING ERRCODE = '23514';
END;
$$;
--> statement-breakpoint
CREATE TRIGGER keep_published_task_marks BEFORE UPDATE OF max_marks ON teacher_tasks
  FOR EACH ROW WHEN (OLD.published_at IS NOT NULL AND OLD.max_marks <> NEW.max_marks)
  EXECUTE FUNCTION keep_published_task_marks();
