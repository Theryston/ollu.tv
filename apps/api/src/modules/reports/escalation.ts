import { and, desc, eq, gt, inArray, isNull, ne, sql } from "drizzle-orm";
import type { Database } from "../database/database.module.js";
import { visibleRecords } from "../database/record-visibility.js";
import { banEvents } from "../reviews/reviews.schema.js";
import type { SignalsRepository } from "../signals/signals.repository.js";
import { users } from "../users/users.schema.js";
import { reports } from "./reports.schema.js";

const day = 86_400_000;
export const recent = gt(reports.createdAt, sql`statement_timestamp() - interval '720 hours'`);

export async function lockSubject(tx: Database, id: string) {
  // Serialize with manual decisions and Appeals. Allow foreign-key checks on the other participant.
  const [row] = await tx.select({ id: users.id }).from(users)
    .where(and(eq(users.id, id), eq(users.isGuest, true), visibleRecords(users))).for("no key update");
  if (!row) return false;
  const [state] = await tx.select({ available: sql<boolean>`
    ${users.bannedUntil} is null or ${users.bannedUntil} <= statement_timestamp()` })
    .from(users).where(eq(users.id, id));
  return state?.available === true;
}

async function nextLevel(tx: Database, guestId: string) {
  const b = banEvents;
  const history = await tx.select({ action: b.action, level: b.automaticLevel }).from(b)
    .where(and(visibleRecords(b), eq(b.guestId, guestId))).orderBy(desc(b.createdAt), desc(b.id));
  // Only an active Ban can be reversed, so a reversal immediately follows its issue.
  const counted = history.filter((event, i) => event.level !== null && history[i - 1]?.action !== "reverse");
  return Math.min(3, counted.length + 1);
}

// Called only while holding the subject lock, inside the Report or review transaction.
export async function escalate(tx: Database, guestId: string, signals: SignalsRepository) {
  const open = and(visibleRecords(reports), eq(reports.reportedId, guestId), isNull(reports.closedAt));
  const rows = await tx.select({
    id: reports.id, reporter: reports.reporterId, eligibility: reports.eligibility,
  }).from(reports).where(and(open, recent, ne(reports.eligibility, "excluded")))
    .orderBy(desc(reports.createdAt), desc(reports.id));

  // Persist uncertainty. A signal expiring or a browser changing later cannot clear a hold.
  const observations = await signals.active(rows.map(row => row.reporter), Date.now(), true)
    .catch(() => new Map<string, string[]>());
  const owners = new Map<string, string>();
  const uncertain = new Set<string>();
  for (const [reporter, ids] of observations) {
    for (const id of ids) {
      const owner = owners.get(id);
      if (owner && owner !== reporter) {
        uncertain.add(owner);
        uncertain.add(reporter);
      }
      owners.set(id, reporter);
    }
  }

  const held: string[] = [];
  const evidence = new Map<string, string>();
  for (const row of rows) {
    if (row.eligibility === "review") continue;
    if (row.eligibility === "eligible" && (!observations.get(row.reporter)?.length || uncertain.has(row.reporter))) {
      held.push(row.id);
    } else if (!evidence.has(row.reporter)) {
      evidence.set(row.reporter, row.id);
    }
  }
  if (held.length) {
    await tx.update(reports).set({ eligibility: "review" }).where(and(open, inArray(reports.id, held)));
  }
  if (evidence.size < 3) return false;

  const level = await nextLevel(tx, guestId);
  const now = new Date();
  const until = level === 3 ? null : new Date(now.getTime() + (level === 1 ? day : 7 * day));
  await tx.update(users).set({ bannedUntil: until ?? sql`'infinity'::timestamptz` })
    .where(and(visibleRecords(users), eq(users.id, guestId)));
  await tx.insert(banEvents).values({
    guestId, action: "ban", automaticLevel: level, until, reportIds: [...evidence.values()].slice(0, 3),
    reason: "Three eligible Reports from distinct reporters within 30 days.",
    createdAt: now, updatedAt: now,
  });
  // Close the entire round, including duplicates and pending reviews, even if later reversed.
  await tx.update(reports).set({ closedAt: now }).where(open);
  return true;
}
