import { users } from "../users/users.schema.js";
import { index, pgTable, text, timestamp, uuid } from "drizzle-orm/pg-core";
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
  accountId: uuid("account_id").notNull().references(() => accounts.id),
  guestId: uuid("guest_id").notNull().references(() => users.id),
  action: text("action", { enum: ["ban", "lift", "reverse"] }).notNull(),
  reason: text("reason").notNull(),
  until: timestamp("until", { withTimezone: true }),
}, table => [index("ban_events_guest_idx").on(table.guestId, table.createdAt, table.id)]);
