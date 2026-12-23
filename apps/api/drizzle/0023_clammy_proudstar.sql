ALTER TABLE "ban_events" ALTER COLUMN "account_id" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "reports" ADD COLUMN "eligibility" text DEFAULT 'review' NOT NULL;--> statement-breakpoint
ALTER TABLE "reports" ADD COLUMN "reviewed_by" uuid;--> statement-breakpoint
ALTER TABLE "reports" ADD COLUMN "reviewed_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "reports" ADD COLUMN "closed_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "ban_events" ADD COLUMN "automatic_level" integer;--> statement-breakpoint
ALTER TABLE "ban_events" ADD COLUMN "report_ids" uuid[];--> statement-breakpoint
ALTER TABLE "reports" ADD CONSTRAINT "reports_reviewed_by_accounts_id_fk" FOREIGN KEY ("reviewed_by") REFERENCES "public"."accounts"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "reports_escalation_idx" ON "reports" USING btree ("reported_id","closed_at","created_at");--> statement-breakpoint
ALTER TABLE "ban_events" ADD CONSTRAINT "ban_event_source" CHECK (
    ("ban_events"."account_id" is not null and "ban_events"."automatic_level" is null and "ban_events"."report_ids" is null)
    or ("ban_events"."account_id" is null and "ban_events"."action" = 'ban' and "ban_events"."automatic_level" is not null
        and "ban_events"."automatic_level" between 1 and 3 and "ban_events"."report_ids" is not null and cardinality("ban_events"."report_ids") = 3)
  );