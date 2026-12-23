CREATE TABLE "conversations" (
	"id" uuid PRIMARY KEY NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"deleted_at" timestamp with time zone,
	"first_guest_id" uuid NOT NULL,
	"second_guest_id" uuid NOT NULL,
	"mode" text NOT NULL,
	"started_at" timestamp with time zone NOT NULL,
	"ended_at" timestamp with time zone,
	"end_reason" text,
	CONSTRAINT "distinct_guests" CHECK ("conversations"."first_guest_id" <> "conversations"."second_guest_id"),
	CONSTRAINT "conversation_mode" CHECK ("conversations"."mode" in ('text', 'voice', 'video')),
	CONSTRAINT "conversation_end" CHECK (
    ("conversations"."ended_at" is null and "conversations"."end_reason" is null)
    or ("conversations"."ended_at" is not null and "conversations"."ended_at" >= "conversations"."started_at"
        and "conversations"."end_reason" is not null and "conversations"."end_reason" in ('leave', 'next', 'expired', 'access-lost'))
  )
);
--> statement-breakpoint
ALTER TABLE "conversations" ADD CONSTRAINT "conversations_first_guest_id_users_id_fk" FOREIGN KEY ("first_guest_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "conversations" ADD CONSTRAINT "conversations_second_guest_id_users_id_fk" FOREIGN KEY ("second_guest_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;