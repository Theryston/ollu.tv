import type { ReportReason } from "@ollu/contracts";
import { accounts } from "../admin/admin.schema.js";
import { index, timestamp, pgTable, text, unique, uuid } from "drizzle-orm/pg-core";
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
  eligibility: text("eligibility", { enum: ["eligible", "review", "confirmed", "excluded"] }).notNull().default("review"),
  reviewedBy: uuid("reviewed_by").references(() => accounts.id),
  reviewedAt: timestamp("reviewed_at", { withTimezone: true }),
  closedAt: timestamp("closed_at", { withTimezone: true }),
}, (table) => [
  index("reports_escalation_idx").on(table.reportedId, table.closedAt, table.createdAt),
  unique("one_report_per_participant").on(table.reporterId, table.conversationId),
]);
