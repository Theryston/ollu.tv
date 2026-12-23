import type { ChatAttachment, ChatReceipt } from "@ollu/contracts";
import { integer, pgTable, text, unique, uuid } from "drizzle-orm/pg-core";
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
}, (table) => [
  unique("message_order").on(table.conversationId, table.sequence),
  unique("message_retry").on(table.conversationId, table.senderId, table.clientId),
]);
