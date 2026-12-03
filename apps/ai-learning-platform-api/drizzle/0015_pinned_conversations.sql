ALTER TABLE "chat_conversations" ADD COLUMN "pinned_at" timestamp with time zone;--> statement-breakpoint
CREATE INDEX "chat_conversations_owner_pinned_updated_idx" ON "chat_conversations" ("user_id", "pinned_at", "updated_at");
