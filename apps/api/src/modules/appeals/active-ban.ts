import { and, eq, sql } from "drizzle-orm";
import { users } from "../users/users.schema.js";
import { banEvents } from "../reviews/reviews.schema.js";
import { visibleRecords } from "../database/record-visibility.js";

export const activeBan = and(visibleRecords(users), eq(users.isGuest, true),
  sql`${users.bannedUntil} > statement_timestamp()`);
export const until = sql<Date | null>`case when isfinite(${users.bannedUntil}) then ${users.bannedUntil} end`
  .mapWith(users.bannedUntil);
export const banId = sql<string | null>`(select ${banEvents.id} from ${banEvents}
  where ${banEvents.guestId} = ${users}.id and ${visibleRecords(banEvents)}
  order by ${banEvents.createdAt} desc, ${banEvents.id} desc limit 1)`;
// Older Bans have no decision row. They remain appealable until the first administrative action.
export const restriction = sql<string>`coalesce(${banId}::text, 'legacy:' || extract(epoch from ${users.bannedUntil})::text)`;
