ALTER TABLE "chat_conversations" ADD COLUMN "memory" jsonb;--> statement-breakpoint
ALTER TABLE "chat_conversations" ADD COLUMN "compacting" boolean DEFAULT false NOT NULL;