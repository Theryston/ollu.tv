import { users } from "../users/users.schema.js";
import { sql } from "drizzle-orm";
import { check, integer, index, pgTable, text, timestamp, uuid } from "drizzle-orm/pg-core";
import { accounts } from "../admin/admin.schema.js";
import { conversations } from "../conversations/conversations.schema.js";
import { recordColumns } from "../database/record-columns.js";

export const reviews = pgTable("conversation_reviews", {
  ...recordColumns(),
  accountId: uuid("account_id").notNull().references(() => accounts.id),
  conversationId: uuid("conversation_id").notNull().references(() => conversations.id),
  kind: text("kind", { enum: ["history", "attachment", "recording"] }).notNull(),
  mediaId: uuid("media_id"),
}, table => [index("conversation_reviews_history_idx").on(table.conversationId, table.createdAt)]);

export const banEvents = pgTable("ban_events", {
  ...recordColumns(),
  accountId: uuid("account_id").references(() => accounts.id),
  automaticLevel: integer("automatic_level"),
  reportIds: uuid("report_ids").array(),
  guestId: uuid("guest_id").notNull().references(() => users.id),
  action: text("action", { enum: ["ban", "lift", "reverse"] }).notNull(),
  reason: text("reason").notNull(),
  until: timestamp("until", { withTimezone: true }),
}, table => [
  index("ban_events_guest_idx").on(table.guestId, table.createdAt, table.id),
  check("ban_event_source", sql`
    (${table.accountId} is not null and ${table.automaticLevel} is null and ${table.reportIds} is null)
    or (${table.accountId} is null and ${table.action} = 'ban' and ${table.automaticLevel} is not null
        and ${table.automaticLevel} between 1 and 3 and ${table.reportIds} is not null and cardinality(${table.reportIds}) = 3)
  `),
]);
