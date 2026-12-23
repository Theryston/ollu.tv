import type { AdminVisitorQuery } from "@ollu/contracts";
import { and, eq, gt, inArray, isNotNull, isNull, like, or, sql } from "drizzle-orm";
import { callRecordings as calls } from "../calls/calls.schema.js";
import { messages as m } from "../chat/chat.schema.js";
import { conversations as c } from "../conversations/conversations.schema.js";
import type { Database } from "../database/database.module.js";
import { visibleRecords } from "../database/record-visibility.js";
import { reports } from "../reports/reports.schema.js";
import { users } from "../users/users.schema.js";

export function visitorActivity(db: Database, { mode, minutes, city, country, media, age, reports: role }: AdminVisitorQuery) {
  // Location, media and duration must belong to the same encounter and the same side of it.
  function participants(side: "first" | "second") {
    const guest = side === "first" ? c.firstGuestId : c.secondGuestId;
    const location = side === "first" ? c.firstLocation : c.secondLocation;
    return db.select({ id: guest }).from(c).where(and(
      visibleRecords(c),
      mode && mode !== "calls" ? eq(c.mode, mode) : undefined,
      city ? sql`lower(${location}->>'city') = lower(${city})` : undefined,
      country ? sql`${location}->>'country' = ${country}` : undefined,
      // elapsedMs carries forward across retries. Never sum attempts or include setup/holds.
      minutes || (mode && mode !== "text") ? inArray(c.id,
        db.select({ id: calls.conversationId }).from(calls).where(and(
          visibleRecords(calls), gt(calls.elapsedMs, Number(minutes ?? 0) * 60_000),
        ))) : undefined,
      media ? sql`(${guest}, ${c.id}) in (${db.select({ sender: m.senderId, conversation: m.conversationId })
        .from(m).where(and(visibleRecords(m), isNotNull(m.attachmentType),
          media === "once" ? eq(m.viewOnce, true) : undefined,
          media === "photo" || media === "video" ? like(m.attachmentType, media === "photo" ? "image/%" : "video/%") : undefined,
        ))})` : undefined,
    ));
  }
  return and(
    age ? (age === "confirmed" ? isNotNull(users.ageConfirmedAt) : isNull(users.ageConfirmedAt)) : undefined,
    role ? inArray(users.id, db.select({ id: role === "sent" ? reports.reporterId : reports.reportedId })
      .from(reports).where(visibleRecords(reports))) : undefined,
    mode || minutes || city || country || media
      ? or(inArray(users.id, participants("first")), inArray(users.id, participants("second"))) : undefined,
  );
}
