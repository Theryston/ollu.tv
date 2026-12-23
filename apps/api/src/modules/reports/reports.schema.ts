import type { ReportReason } from "@ollu/contracts";
import { pgTable, text, unique, uuid } from "drizzle-orm/pg-core";
import { conversations } from "../conversations/conversations.schema.js";
import { recordColumns } from "../database/record-columns.js";
import { users } from "../users/users.schema.js";

export const reports = pgTable("reports", {
  ...recordColumns(),
  reporterId: uuid("reporter_id").notNull().references(() => users.id),
  reportedId: uuid("reported_id").notNull().references(() => users.id),
  conversationId: uuid("conversation_id").notNull().references(() => conversations.id),
  reason: text("reason").$type<ReportReason>().notNull(),
  comment: text("comment"),
}, (table) => [
  unique("one_report_per_participant").on(table.reporterId, table.conversationId),
]);
