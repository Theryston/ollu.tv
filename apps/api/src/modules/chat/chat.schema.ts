import type { ChatAttachment, ChatReceipt } from "@ollu/contracts";
import { boolean, integer, pgTable, text, timestamp, unique, uuid } from "drizzle-orm/pg-core";
import { conversations } from "../conversations/conversations.schema.js";
import { recordColumns } from "../database/record-columns.js";
import { users } from "../users/users.schema.js";

export const messages = pgTable("messages", {
  ...recordColumns(),
  conversationId: uuid("conversation_id").notNull().references(() => conversations.id),
  senderId: uuid("sender_id").notNull().references(() => users.id),
  clientId: uuid("client_id").notNull(),
  sequence: integer("sequence").notNull(),
  receipt: text("receipt").$type<ChatReceipt>().notNull().default("saved"),
  text: text("text").notNull(),
  attachmentKey: text("attachment_key"),
  attachmentType: text("attachment_type").$type<ChatAttachment["type"]>(),
  attachmentBytes: integer("attachment_bytes"),
  attachmentDigest: text("attachment_digest"),
  attachmentPreview: text("attachment_preview"),
  viewOnce: boolean("view_once").notNull().default(false),
  openingId: uuid("opening_id"),
  openingTab: text("opening_tab"),
  openingExpiresAt: timestamp("opening_expires_at", { withTimezone: true }),
  openingServed: boolean("opening_served").notNull().default(false),
  openingPrepared: boolean("opening_prepared").notNull().default(false),
  openedAt: timestamp("opened_at", { withTimezone: true }),
}, (table) => [
  unique("message_order").on(table.conversationId, table.sequence),
  unique("message_retry").on(table.conversationId, table.senderId, table.clientId),
]);

// The same transaction that inserts a message retires its pending S3 key.
export const pendingAttachments = pgTable("pending_attachments", {
  ...recordColumns(),
  namespace: text("namespace").notNull(),
  objectKey: text("object_key").notNull().unique(),
  discardAfter: timestamp("discard_after", { withTimezone: true }).notNull(),
  discarding: boolean("discarding").notNull().default(false),
});
