import type { Mode, ReportLocation } from "@ollu/contracts";
import { sql } from "drizzle-orm";
import { check, jsonb, pgTable, text, timestamp, uuid } from "drizzle-orm/pg-core";
import { recordColumns } from "../database/record-columns.js";
import { users } from "../users/users.schema.js";

export const endReasons = ["leave", "next", "expired", "access-lost"] as const;

export const conversations = pgTable("conversations", {
  ...recordColumns(),
  firstGuestId: uuid("first_guest_id").notNull().references(() => users.id),
  secondGuestId: uuid("second_guest_id").notNull().references(() => users.id),
  firstLocation: jsonb("first_location").$type<ReportLocation>(),
  secondLocation: jsonb("second_location").$type<ReportLocation>(),
  mode: text("mode").$type<Mode>().notNull(),
  startedAt: timestamp("started_at", { withTimezone: true }).notNull(),
  endedAt: timestamp("ended_at", { withTimezone: true }),
  endReason: text("end_reason", { enum: endReasons }),
}, (table) => [
  check("distinct_guests", sql`${table.firstGuestId} <> ${table.secondGuestId}`),
  check("conversation_mode", sql`${table.mode} in ('text', 'voice', 'video')`),
  check("conversation_end", sql`
    (${table.endedAt} is null and ${table.endReason} is null)
    or (${table.endedAt} is not null and ${table.endedAt} >= ${table.startedAt}
        and ${table.endReason} is not null and ${table.endReason} in ('leave', 'next', 'expired', 'access-lost'))
  `),
]);
