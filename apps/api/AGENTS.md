# API

## Feature modules

- Group each capability in `src/modules/<feature>/`. Register its `<feature>.module.ts` in [AppModule](src/app.module.ts). Export only providers used by other modules. Put shared HTTP infrastructure in `src/shared/http/` and environment validation in [AppConfig](src/config/config.module.ts).
- Controllers translate HTTP input and output. Use a strict Zod schema from [the shared contracts](../../packages/contracts/src/index.ts) for structured input, for example `@Body(new ZodValidationPipe(schema))`. The [pipe](src/shared/http/zod-validation.pipe.ts) rejects invalid data with HTTP 400. Check permissions on the server and select response fields explicitly. Keep private data, tokens, and provider errors out of responses and logs.
- Put one application action in each `services/<verb>-<subject>.service.ts`. Expose only public `execute()`. Keep dependencies and helpers private. See [SuggestCountryRoomService](src/modules/country-room/services/suggest-country-room.service.ts). Infrastructure providers and repositories can expose the operations their callers need.
- Keep persistence in the owning module's `<feature>.repository.ts`. Inject the shared `Database` with `@InjectDrizzle()`. Services call repositories. If several writes must succeed together, run them in one transaction and use its handle for every query.

## Database lifecycle

1. Define tables with `pgTable()` in the owning module's `*.schema.ts`. Spread [recordColumns()](src/modules/database/record-columns.ts) into every table. Drizzle supplies UUIDv7 on insert and advances `updated_at` on update. PostgreSQL defaults both creation and update times on insert. Keep identifiers and lifecycle fields under server control.
2. Include the schema in the [database module](src/modules/database/database.module.ts) for relational queries. Drizzle Kit discovers schema files through [its glob](drizzle.config.ts). Run `nub run db:generate` at the repository root, inspect the SQL and metadata, then run `nub run db:migrate`. Preserve applied migrations. Use a new migration for corrections.
3. Follow [UsersRepository](src/modules/users/users.repository.ts). Scope normal reads and updates with [visibleRecords(table)](src/modules/database/record-visibility.ts), including joined tables. Put the visibility condition for an optional joined row in the join predicate. Use `"deleted"` or `"all"` only for an explicit use case.
4. Repository `delete(id)` updates `deleted_at` on active rows only. `restore(id)` clears it on archived rows only. Reserve Drizzle's physical `db.delete(table)` for a deliberately authorized `hardDelete(id)` with a bounded predicate. Raw Drizzle reads include archived rows. SQL issued outside Drizzle must supply its own UUIDv7 and update timestamps.
5. Cover each new persistence lifecycle with a PostgreSQL test using synthetic records and rollback. Check active and archived visibility, repeated deletion, update timestamps, and that unrelated rows stay untouched. See the [lifecycle test](test/record-lifecycle.test.ts).
