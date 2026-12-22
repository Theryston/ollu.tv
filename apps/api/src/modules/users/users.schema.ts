import { boolean, pgTable, text, timestamp } from "drizzle-orm/pg-core";
import { recordColumns } from "../database/record-columns.js";

export const users = pgTable("users", {
  ...recordColumns(),
  isGuest: boolean("is_guest").notNull(),
  guestTokenHash: text("guest_token_hash").unique(),
  bannedUntil: timestamp("banned_until", { withTimezone: true }),
});
