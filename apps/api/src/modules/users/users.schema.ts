import { boolean, pgTable } from "drizzle-orm/pg-core";
import { recordColumns } from "../database/record-columns.js";

export const users = pgTable("users", {
  ...recordColumns(),
  isGuest: boolean("is_guest").notNull(),
});
