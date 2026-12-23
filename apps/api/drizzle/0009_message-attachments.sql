ALTER TABLE "messages" ADD COLUMN "attachment_key" text;--> statement-breakpoint
ALTER TABLE "messages" ADD COLUMN "attachment_type" text;--> statement-breakpoint
ALTER TABLE "messages" ADD COLUMN "attachment_bytes" integer;--> statement-breakpoint
ALTER TABLE "messages" ADD COLUMN "attachment_digest" text;