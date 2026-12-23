import { Injectable } from "@nestjs/common";
import { InjectDrizzle } from "@nestjs/drizzle";
import type { ReportConversation, SubmitReport } from "@ollu/contracts";
import { and, desc, eq, gt, inArray, isNull, notExists, or, sql } from "drizzle-orm";
import { conversations } from "../conversations/conversations.schema.js";
import type { Database } from "../database/database.module.js";
import { reports } from "./reports.schema.js";
import { visibleRecords, type RecordVisibility } from "../database/record-visibility.js";

const exclusionMs = 24 * 60 * 60_000;
const windowMs = 10 * 60_000;

@Injectable()
export class ReportsRepository {
  constructor(@InjectDrizzle() private readonly db: Database) {}

  pendingDepartures(participants: string[]) {
    const { reporterId, conversationId } = reports;
    return this.db.select({ reporterId, conversationId }).from(reports)
      .innerJoin(conversations, eq(conversations.id, conversationId))
      .where(and(
        visibleRecords(reports), visibleRecords(conversations), isNull(conversations.endedAt),
        inArray(reporterId, participants),
      )).orderBy(reports.createdAt, reports.id);
  }

  queue() {
    const { id, conversationId, reporterId, reportedId, reason, comment, createdAt } = reports;
    return this.db.select({ id, conversationId, reporterId, reportedId, reason, comment, createdAt })
      .from(reports).where(visibleRecords(reports)).orderBy(desc(createdAt), desc(id));
  }

  async list(guestId: string): Promise<ReportConversation[]> {
    const c = conversations;
    const encounters = await this.db.select().from(c).where(and(
      visibleRecords(c),
      notExists(this.db.select({ id: reports.id }).from(reports).where(and(
        visibleRecords(reports), eq(reports.conversationId, c.id), eq(reports.reporterId, guestId),
      ))),
      or(eq(c.firstGuestId, guestId), eq(c.secondGuestId, guestId)),
      or(isNull(c.endedAt), gt(c.endedAt, new Date(Date.now() - windowMs))),
    )).orderBy(desc(c.endedAt), desc(c.startedAt), desc(c.id));

    return encounters.map((row) => {
      const partner = row.firstGuestId === guestId ? row.secondLocation : row.firstLocation;
      // Pre-migration Conversations lack a reliable snapshot of the displayed location.
      return {
        conversationId: row.id, mode: row.mode, partner,
        startedAt: row.startedAt.getTime(), endedAt: row.endedAt?.getTime() ?? null,
      };
    });
  }

  save(reporterId: string, { conversationId, reason, comment }: SubmitReport) {
    return this.db.transaction(async (tx) => {
      const c = conversations;
      const [row] = await tx.select().from(c).where(and(
        visibleRecords(c), eq(c.id, conversationId),
        or(eq(c.firstGuestId, reporterId), eq(c.secondGuestId, reporterId)),
      )).for("update");
      if (!row) return;

      // Serialize retries with the end transition and return the original receipt even after expiry.
      const previous = await tx.query.reports.findFirst({ where: and(
        visibleRecords(reports), eq(reports.conversationId, conversationId), eq(reports.reporterId, reporterId),
      ) });
      if (previous) return previous;
      await tx.execute(sql`select pg_advisory_xact_lock(hashtextextended(${reporterId}, 0))`);
      const now = new Date();
      if (row.endedAt && now.getTime() >= row.endedAt.getTime() + windowMs) return "expired" as const;
      const reportedId = row.firstGuestId === reporterId ? row.secondGuestId : row.firstGuestId;
      const [saved] = await tx.insert(reports).values({
        reporterId, reportedId, conversationId, reason, comment: comment || null, createdAt: now, updatedAt: now,
      }).returning();
      return saved;
    });
  }

  // A concurrent submission locks its reporter exclusively. Keep shared locks through the
  // Redis transition so no acceptance can slip between the durable read and the decision.
  async withExclusions<T>(participants: string[], decide: (excluded: Record<string, number>) => Promise<T>) {
    const ids = participants.filter((id) => !id.startsWith("simulation:"));
    if (ids.length < 2) return decide({});
    return this.db.transaction(async (tx) => {
      await tx.execute(sql`select pg_advisory_xact_lock_shared(hashtextextended(id, 0))
        from unnest(${sql.param(ids)}::text[]) as guests(id)`);
      const active = await tx.select({
        reporter: reports.reporterId, subject: reports.reportedId, accepted: reports.createdAt,
      }).from(reports).where(and(
        visibleRecords(reports), gt(reports.createdAt, new Date(Date.now() - exclusionMs)),
        inArray(reports.reporterId, ids), inArray(reports.reportedId, ids),
      ));
      const excluded: Record<string, number> = {};
      for (const { reporter, subject, accepted } of active) {
        const key = [reporter, subject].sort().join(":");
        excluded[key] = Math.max(excluded[key] ?? 0, accepted.getTime() + exclusionMs);
      }
      return decide(excluded);
    });
  }

  findById(id: string, visibility: RecordVisibility = "active") {
    return this.db.query.reports.findFirst({
      where: and(eq(reports.id, id), visibleRecords(reports, visibility)),
    });
  }

  async delete(id: string) {
    const [archived] = await this.db.update(reports).set({ deletedAt: sql`statement_timestamp()` })
      .where(and(eq(reports.id, id), visibleRecords(reports))).returning();
    return archived;
  }

  async restore(id: string) {
    const [restored] = await this.db.update(reports).set({ deletedAt: null })
      .where(and(eq(reports.id, id), visibleRecords(reports, "deleted"))).returning();
    return restored;
  }
}
