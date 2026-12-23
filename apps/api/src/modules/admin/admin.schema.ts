import { boolean, index, pgTable, text, uuid } from "drizzle-orm/pg-core";
import { recordColumns } from "../database/record-columns.js";

export const accounts = pgTable("accounts", {
  ...recordColumns(),
  email: text("email").unique().notNull(),
  passwordHash: text("password_hash").notNull(),
  isAdministrator: boolean("is_administrator").notNull().default(false),
});

export const adminSessions = pgTable("admin_sessions", {
  ...recordColumns(),
  accountId: uuid("account_id").notNull().references(() => accounts.id),
  tokenHash: text("token_hash").unique().notNull(),
}, (table) => [index("admin_sessions_account_idx").on(table.accountId)]);
