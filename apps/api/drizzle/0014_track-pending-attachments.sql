CREATE TABLE "pending_attachments" (
	"id" uuid PRIMARY KEY NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"deleted_at" timestamp with time zone,
	"namespace" text NOT NULL,
	"object_key" text NOT NULL,
	"discard_after" timestamp with time zone NOT NULL,
	"discarding" boolean DEFAULT false NOT NULL,
	CONSTRAINT "pending_attachments_object_key_unique" UNIQUE("object_key")
);
