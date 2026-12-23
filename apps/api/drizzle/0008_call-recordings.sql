CREATE TABLE "call_recordings" (
	"id" uuid PRIMARY KEY NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"deleted_at" timestamp with time zone,
	"conversation_id" uuid NOT NULL,
	"status" text DEFAULT 'preparing' NOT NULL,
	"object_key" text NOT NULL,
	"room_sid" text,
	"egress_id" text,
	"elapsed_ms" bigint DEFAULT 0 NOT NULL,
	"runtime" jsonb,
	"lease_until" timestamp with time zone,
	"retired_at" timestamp with time zone,
	CONSTRAINT "call_recordings_object_key_unique" UNIQUE("object_key"),
	CONSTRAINT "call_recordings_room_sid_unique" UNIQUE("room_sid"),
	CONSTRAINT "call_recordings_egress_id_unique" UNIQUE("egress_id"),
	CONSTRAINT "recording_status" CHECK ("call_recordings"."status" in ('preparing', 'active', 'finalizing', 'complete', 'incomplete', 'failed'))
);
--> statement-breakpoint
ALTER TABLE "call_recordings" ADD CONSTRAINT "call_recordings_conversation_id_conversations_id_fk" FOREIGN KEY ("conversation_id") REFERENCES "public"."conversations"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "current_call" ON "call_recordings" USING btree ("conversation_id") WHERE "call_recordings"."retired_at" is null;