ALTER TABLE "users" ADD COLUMN "guest_token_hash" text;--> statement-breakpoint
ALTER TABLE "users" ADD COLUMN "banned_until" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "users" ADD CONSTRAINT "users_guest_token_hash_unique" UNIQUE("guest_token_hash");