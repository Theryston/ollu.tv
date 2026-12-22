import { boolean, pgTable, text, timestamp } from "drizzle-orm/pg-core";
import { recordColumns } from "../database/record-columns.js";

export const users = pgTable("users", {
  ...recordColumns(),
  isGuest: boolean("is_guest").notNull(),
  guestTokenHash: text("guest_token_hash").unique(),
  ageConfirmedAt: timestamp("age_confirmed_at", { withTimezone: true }),
  bannedUntil: timestamp("banned_until", { withTimezone: true }),
});
