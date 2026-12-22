CREATE SCHEMA "active";
--> statement-breakpoint
CREATE FUNCTION "active"."write_record_metadata"() RETURNS trigger
LANGUAGE plpgsql
SET search_path = pg_catalog
AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    IF NEW.id IS NULL OR substr(NEW.id::text, 15, 1) <> '7' THEN
      RAISE EXCEPTION 'New record IDs must be UUIDv7'
        USING ERRCODE = '23514';
    END IF;
  ELSE
    NEW.updated_at := statement_timestamp();
  END IF;
  RETURN NEW;
END;
$$;
--> statement-breakpoint
CREATE FUNCTION "active"."soft_delete_record"() RETURNS trigger
LANGUAGE plpgsql
SET search_path = pg_catalog
AS $$
DECLARE
  affected_rows bigint;
BEGIN
  EXECUTE format(
    'UPDATE public.%I SET deleted_at = statement_timestamp()
     WHERE id = $1 AND deleted_at IS NULL RETURNING deleted_at, updated_at',
    TG_TABLE_NAME
  )
  INTO OLD.deleted_at, OLD.updated_at
  USING OLD.id;

  GET DIAGNOSTICS affected_rows = ROW_COUNT;
  IF affected_rows = 0 THEN
    RETURN NULL;
  END IF;
  RETURN OLD;
END;
$$;
--> statement-breakpoint
CREATE FUNCTION "active"."register_table"(target regclass) RETURNS void
LANGUAGE plpgsql
SET search_path = pg_catalog
AS $$
DECLARE
  table_name name;
BEGIN
  SELECT c.relname INTO table_name
  FROM pg_class AS c
  JOIN pg_namespace AS n ON n.oid = c.relnamespace
  WHERE c.oid = target AND n.nspname = 'public' AND c.relkind IN ('r', 'p');

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Active records require a table in the public schema: %', target;
  END IF;

  EXECUTE format(
    'CREATE OR REPLACE VIEW active.%I AS SELECT * FROM public.%I WHERE deleted_at IS NULL',
    table_name, table_name
  );
  EXECUTE format(
    'CREATE OR REPLACE TRIGGER write_record_metadata BEFORE INSERT OR UPDATE ON public.%I
     FOR EACH ROW EXECUTE FUNCTION active.write_record_metadata()',
    table_name
  );
  EXECUTE format(
    'CREATE OR REPLACE TRIGGER soft_delete_record INSTEAD OF DELETE ON active.%I
     FOR EACH ROW EXECUTE FUNCTION active.soft_delete_record()',
    table_name
  );
END;
$$;
--> statement-breakpoint
SELECT "active"."register_table"('public.users'::regclass);
