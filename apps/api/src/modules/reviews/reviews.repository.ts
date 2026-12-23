import { visitorActivity } from "./visitor-activity.js";
import { messages } from "../chat/chat.schema.js";
import { callRecordings, videoRecordings } from "../calls/calls.schema.js";
import { banEvents, reviews } from "./reviews.schema.js";
import { BadRequestException, ConflictException, Injectable } from "@nestjs/common";
import { InjectDrizzle } from "@nestjs/drizzle";
import type { AdminBans, BanDecision, AdminConversation, AdminHistory, Mode, AdminVisitorQuery, AdminVisitors, AdminVisitorDetail } from "@ollu/contracts";
import { and, count, desc, eq, not, or, sql } from "drizzle-orm";
import { conversations } from "../conversations/conversations.schema.js";
import type { Database } from "../database/database.module.js";
import { visibleRecords, type RecordVisibility } from "../database/record-visibility.js";
import { reports } from "../reports/reports.schema.js";
import { users } from "../users/users.schema.js";

const guests = and(visibleRecords(users), eq(users.isGuest, true));
const banned = sql<boolean>`coalesce(${users.bannedUntil} > statement_timestamp(), false)`;
const finiteExpiry = sql<Date | null>`case when ${banned} and isfinite(${users.bannedUntil}) then ${users.bannedUntil} end`.mapWith(users.bannedUntil);
const pageSize = 20;

function summary(row: typeof conversations.$inferSelect): AdminConversation {
  const { id, mode, firstGuestId, firstLocation, secondGuestId, secondLocation, startedAt, endedAt } = row;
  return { id, mode, firstGuestId, firstLocation, secondGuestId, secondLocation,
    startedAt: startedAt.getTime(), endedAt: endedAt?.getTime() ?? null };
}

@Injectable()
export class ReviewsRepository {
  constructor(@InjectDrizzle() private readonly db: Database) {}

  async media(id: string, mediaId: string, kind: "attachment" | "recording") {
    const [conversation] = await this.db.select({ mode: conversations.mode }).from(conversations)
      .where(and(visibleRecords(conversations), eq(conversations.id, id)));
    if (!conversation) return;
    if (kind === "recording") {
      const recording = (await this.recordings(id, conversation.mode)).find(row => row.id === mediaId);
      if (!recording?.key) return;
      return { key: recording.key, type: conversation.mode === "video" ? "video/mp4" : "audio/ogg" };
    }
    const [file] = await this.db.select({ key: messages.attachmentKey, type: messages.attachmentType }).from(messages)
      .where(and(visibleRecords(messages), eq(messages.conversationId, id), eq(messages.id, mediaId)));
    if (file?.key && file.type) return { key: file.key, type: file.type };
  }

  async history(id: string, accountId: string): Promise<AdminHistory | undefined> {
    const row = await this.db.query.conversations.findFirst({
      where: and(visibleRecords(conversations), eq(conversations.id, id)),
    });
    if (!row) return;
    await this.log({ conversationId: id, accountId, kind: "history" });
    const m = messages;
    const chat = await this.db.select({
      id: m.id, senderId: m.senderId, text: m.text, createdAt: m.createdAt,
      type: m.attachmentType, bytes: m.attachmentBytes, viewOnce: m.viewOnce, openedAt: m.openedAt,
    }).from(m).where(and(visibleRecords(m), eq(m.conversationId, id))).orderBy(m.sequence);
    const recordings = await this.recordings(id, row.mode);
    const log = await this.db.select({
      accountId: reviews.accountId, kind: reviews.kind, createdAt: reviews.createdAt,
    }).from(reviews).where(and(visibleRecords(reviews), eq(reviews.conversationId, id)))
      .orderBy(desc(reviews.createdAt), desc(reviews.id));
    return {
      ...summary(row),
      messages: chat.map(({ type, bytes, viewOnce, openedAt, createdAt, ...message }) => ({
        ...message, createdAt: createdAt.getTime(),
        attachment: type && bytes ? { type, bytes, viewOnce, opened: !!openedAt } : null,
      })),
      recordings: recordings.map(({ id, status, key }) => ({ id, status, available: !!key })),
      reviews: log.map(entry => ({ ...entry, createdAt: entry.createdAt.getTime() })),
    };
  }

  private async recordings(conversationId: string, mode: Mode) {
    if (mode === "text") return [];
    // Prefer the assembled video. Fall back to the individual attempts when
    // assembly failed or a legacy Conversation has no aggregate recording.
    if (mode === "video") {
      const v = videoRecordings;
      const [video] = await this.db.select({ id: v.id, status: v.status, key: v.objectKey })
        .from(v).where(and(visibleRecords(v), eq(v.conversationId, conversationId)));
      if (video && video.status !== "failed") return [video];
    }
    const c = callRecordings;
    const attempts = await this.db.select({ id: c.id, status: c.status, key: c.objectKey })
      .from(c).where(and(visibleRecords(c), eq(c.conversationId, conversationId))).orderBy(c.createdAt, c.id);
    return attempts.map(row => ({
      ...row, key: row.status === "complete" || row.status === "incomplete" ? row.key : null,
    }));
  }

  async log(entry: Pick<typeof reviews.$inferInsert, "accountId" | "conversationId" | "kind" | "mediaId">) {
    const [saved] = await this.db.insert(reviews).values(entry).returning();
    if (!saved) throw new Error("Review insert returned no row.");
    return saved;
  }

  findById(id: string, visibility: RecordVisibility = "active") {
    return this.db.query.reviews.findFirst({ where: and(eq(reviews.id, id), visibleRecords(reviews, visibility)) });
  }

  async delete(id: string) {
    const [archived] = await this.db.update(reviews).set({ deletedAt: sql`statement_timestamp()` })
      .where(and(eq(reviews.id, id), visibleRecords(reviews))).returning();
    return archived;
  }

  async restore(id: string) {
    const [restored] = await this.db.update(reviews).set({ deletedAt: null })
      .where(and(eq(reviews.id, id), visibleRecords(reviews, "deleted"))).returning();
    return restored;
  }

  async bans(id: string, change?: { accountId: string; decision: BanDecision }): Promise<AdminBans | undefined> {
    return this.db.transaction(async tx => {
      const where = and(guests, eq(users.id, id));
      // Serialize decisions across workers, including two submissions from the same screen.
      const [guest] = await tx.select({ id: users.id }).from(users).where(where).for(change ? "update" : "share");
      if (!guest) return;
      const [current] = await tx.select({ banned, bannedUntil: finiteExpiry }).from(users).where(where);
      if (!current) return;
      let active = current.banned;
      let expiry: number | null = current.bannedUntil?.getTime() ?? null;
      const b = banEvents;
      const entries = await tx.select({
        id: b.id, accountId: b.accountId, automaticLevel: b.automaticLevel, reportIds: b.reportIds,
        createdAt: b.createdAt, action: b.action, reason: b.reason, until: b.until,
      }).from(b).where(and(visibleRecords(b), eq(b.guestId, id))).orderBy(desc(b.createdAt), desc(b.id));
      if (change) {
        const { action, until, reason, previous } = change.decision;
        const issuing = action === "ban";
        if (previous !== (entries[0]?.id ?? null) || issuing === active || (!issuing && until !== expiry)) {
          throw new ConflictException();
        }
        if (issuing && until !== null && until <= Date.now()) throw new BadRequestException();
        const date = until === null ? null : new Date(until);
        await tx.update(users).set({ bannedUntil: issuing ? date ?? sql`'infinity'::timestamptz` : null }).where(where);
        const [saved] = await tx.insert(b).values({
          guestId: id, accountId: change.accountId, action, reason, until: date,
          createdAt: sql`statement_timestamp()`, updatedAt: sql`statement_timestamp()`,
        }).returning();
        if (!saved) throw new Error("Ban event insert returned no row.");
        entries.unshift(saved);
        active = issuing;
        expiry = issuing ? until : null;
      }
      return {
        id, banned: active, bannedUntil: expiry,
        banEvents: entries.map(({ id, accountId, action, reason, until, createdAt, automaticLevel, reportIds }) => ({
          id, accountId, action, reason, automaticLevel, reportIds, until: until?.getTime() ?? null, createdAt: createdAt.getTime(),
        })),
      };
    });
  }

  private visitors() {
    return this.db.select({
      id: users.id, createdAt: users.createdAt, ageConfirmedAt: users.ageConfirmedAt, banned,
      bannedUntil: finiteExpiry,
      conversations: this.db.$count(conversations, and(visibleRecords(conversations),
        or(eq(conversations.firstGuestId, users.id), eq(conversations.secondGuestId, users.id)))),
      reportsReceived: this.db.$count(reports, and(visibleRecords(reports), eq(reports.reportedId, users.id))),
      reportsSent: this.db.$count(reports, and(visibleRecords(reports), eq(reports.reporterId, users.id))),
    }).from(users);
  }

  async list(query: AdminVisitorQuery): Promise<AdminVisitors> {
    const { page, search, status } = query;
    const filter = and(visitorActivity(this.db, query), search ? sql`${users.id}::text like ${"%" + search.toLowerCase() + "%"}` : undefined,
      status === "all" ? undefined : status === "banned" ? banned : not(banned));
    const [counts] = await this.db.select({
      visitors: count(),
      banned: sql<number>`count(*) filter (where ${banned})`.mapWith(Number),
      total: filter ? sql<number>`count(*) filter (where ${filter})`.mapWith(Number) : count(),
      reports: this.db.$count(reports, visibleRecords(reports)),
      conversations: this.db.$count(conversations, visibleRecords(conversations)),
    }).from(users).where(guests);
    if (!counts) throw new Error("Visitor counts returned no row.");
    const { total, ...stats } = counts;
    const rows = await this.visitors().where(and(guests, filter))
      .orderBy(desc(users.createdAt), desc(users.id)).limit(pageSize).offset((page - 1) * pageSize);
    return { page, pageSize, total, visitors: rows.map(visitorDates), stats };
  }

  async detail(id: string): Promise<AdminVisitorDetail | undefined> {
    const [visitor] = await this.visitors().where(and(guests, eq(users.id, id)));
    if (!visitor) return;
    const history = await this.db.select().from(conversations).where(and(visibleRecords(conversations),
      or(eq(conversations.firstGuestId, id), eq(conversations.secondGuestId, id))))
      .orderBy(desc(conversations.startedAt), desc(conversations.id));
    const r = reports;
    const rows = await this.db.select({
      id: r.id, reporterId: r.reporterId, reportedId: r.reportedId, conversationId: r.conversationId,
      reason: r.reason, comment: r.comment, createdAt: r.createdAt,
    }).from(r).where(and(visibleRecords(r), or(eq(r.reporterId, id), eq(r.reportedId, id))))
      .orderBy(desc(r.createdAt), desc(r.id));
    return { ...visitorDates(visitor), history: history.map(summary),
      reports: rows.map(({ createdAt, ...row }) => ({ ...row, submittedAt: createdAt.getTime() })) };
  }
}

function visitorDates<T extends { createdAt: Date; ageConfirmedAt: Date | null; bannedUntil: Date | null }>(
  { createdAt, ageConfirmedAt, bannedUntil, ...row }: T,
) {
  return { ...row, createdAt: createdAt.getTime(), ageConfirmedAt: ageConfirmedAt?.getTime() ?? null,
    bannedUntil: bannedUntil?.getTime() ?? null };
}
