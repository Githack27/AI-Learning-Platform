CREATE OR REPLACE FUNCTION protect_approved_knowledge() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_TABLE_NAME = 'source_documents' THEN
    IF OLD.status = 'APPROVED' AND OLD.visibility = 'GLOBAL' THEN
      RAISE EXCEPTION 'Approved global documents are immutable; create a new version';
    END IF;
  ELSIF OLD.status = 'APPROVED' THEN
    RAISE EXCEPTION 'Approved curriculum versions are immutable; create a new version';
  END IF;
  IF TG_OP = 'DELETE' THEN RETURN OLD; END IF;
  RETURN NEW;
END $$;
--> statement-breakpoint
CREATE TRIGGER protect_approved_documents BEFORE UPDATE OR DELETE ON source_documents FOR EACH ROW EXECUTE FUNCTION protect_approved_knowledge();
--> statement-breakpoint
CREATE TRIGGER protect_approved_curricula BEFORE UPDATE OR DELETE ON curriculum_versions FOR EACH ROW EXECUTE FUNCTION protect_approved_knowledge();
--> statement-breakpoint
ALTER TABLE knowledge_chunks ADD CONSTRAINT chunks_positive_page CHECK (page_number IS NULL OR page_number > 0);
--> statement-breakpoint
ALTER TABLE curriculum_nodes ADD CONSTRAINT nodes_positive_page CHECK (source_page_number IS NULL OR source_page_number > 0);
--> statement-breakpoint
ALTER TABLE knowledge_topic_relations ADD CONSTRAINT topic_relation_kind CHECK (relation_type IN ('PREREQUISITE_OF','RELATED_TO','PART_OF','ADVANCED_VERSION_OF','APPLIED_IN') AND source_topic_id <> target_topic_id);

--> statement-breakpoint
CREATE OR REPLACE FUNCTION protect_approved_nodes() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE version_id uuid;
BEGIN
  IF TG_OP = 'DELETE' THEN version_id = OLD.curriculum_version_id; ELSE version_id = NEW.curriculum_version_id; END IF;
  IF EXISTS (SELECT 1 FROM curriculum_versions WHERE id = version_id AND status = 'APPROVED') OR
     (TG_OP = 'UPDATE' AND EXISTS (SELECT 1 FROM curriculum_versions WHERE id = OLD.curriculum_version_id AND status = 'APPROVED')) THEN
    RAISE EXCEPTION 'Approved curriculum structures are immutable; create a new version';
  END IF;
  IF TG_OP = 'DELETE' THEN RETURN OLD; END IF;
  RETURN NEW;
END $$;
--> statement-breakpoint
CREATE TRIGGER protect_curriculum_nodes BEFORE INSERT OR UPDATE OR DELETE ON curriculum_nodes FOR EACH ROW EXECUTE FUNCTION protect_approved_nodes();
