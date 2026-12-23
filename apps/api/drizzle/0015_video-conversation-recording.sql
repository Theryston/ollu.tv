CREATE TABLE "video_recordings" (
	"id" uuid PRIMARY KEY NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"deleted_at" timestamp with time zone,
	"conversation_id" uuid NOT NULL,
	"namespace" text NOT NULL,
	"status" text DEFAULT 'collecting' NOT NULL,
	"object_key" text,
	"lease_until" timestamp with time zone,
	"attempts" integer DEFAULT 0 NOT NULL,
	CONSTRAINT "video_recordings_conversation_id_unique" UNIQUE("conversation_id"),
	CONSTRAINT "video_recordings_object_key_unique" UNIQUE("object_key"),
	CONSTRAINT "video_recording_status" CHECK ("video_recordings"."status" in ('collecting', 'finalizing', 'complete', 'incomplete', 'failed'))
);
--> statement-breakpoint
ALTER TABLE "video_recordings" ADD CONSTRAINT "video_recordings_conversation_id_conversations_id_fk" FOREIGN KEY ("conversation_id") REFERENCES "public"."conversations"("id") ON DELETE no action ON UPDATE no action;