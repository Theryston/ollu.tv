import { pgTable, text, uniqueIndex, uuid } from "drizzle-orm/pg-core";
import { recordColumns } from "../database/record-columns.js";
import { users } from "../users/users.schema.js";

export const appeals = pgTable("appeals", {
  ...recordColumns(),
  guestId: uuid("guest_id").notNull().references(() => users.id),
  restriction: text("restriction").notNull(),
  note: text("note").notNull(),
}, table => [uniqueIndex("one_appeal_per_ban").on(table.guestId, table.restriction)]);
