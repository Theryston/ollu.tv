ALTER TABLE "messages" ADD COLUMN "view_once" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "messages" ADD COLUMN "opening_id" uuid;--> statement-breakpoint
ALTER TABLE "messages" ADD COLUMN "opening_tab" text;--> statement-breakpoint
ALTER TABLE "messages" ADD COLUMN "opening_expires_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "messages" ADD COLUMN "opening_served" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "messages" ADD COLUMN "opened_at" timestamp with time zone;