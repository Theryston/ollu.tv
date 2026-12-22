-- Keep the original table and all rows, including previously archived users.
DROP VIEW "active"."users";
--> statement-breakpoint
DROP TRIGGER "write_record_metadata" ON "public"."users";
--> statement-breakpoint
DROP FUNCTION "active"."register_table"(regclass);
--> statement-breakpoint
DROP FUNCTION "active"."soft_delete_record"();
--> statement-breakpoint
DROP FUNCTION "active"."write_record_metadata"();
--> statement-breakpoint
DROP SCHEMA "active";
