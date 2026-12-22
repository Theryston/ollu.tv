import { randomUUIDv7 } from "node:crypto";
import { sql } from "drizzle-orm";
import { timestamp, uuid } from "drizzle-orm/pg-core";

export function recordColumns() {
  return {
    id: uuid("id").primaryKey().$defaultFn(() => randomUUIDv7()),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .defaultNow()
      .notNull()
      .$onUpdate(() => sql`statement_timestamp()`),
    deletedAt: timestamp("deleted_at", { withTimezone: true }),
  };
}
