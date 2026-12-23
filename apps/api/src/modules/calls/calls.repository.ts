import { Injectable } from "@nestjs/common";
import { InjectDrizzle } from "@nestjs/drizzle";
import { and, desc, eq, inArray, isNotNull, isNull, lt, notExists, or, sql } from "drizzle-orm";
import { randomUUID } from "node:crypto";
import { conversations } from "../conversations/conversations.schema.js";
import type { Database } from "../database/database.module.js";
import { visibleRecords } from "../database/record-visibility.js";
import { retryMs, type Binding, type Progress, type Pulse } from "./call-runtime.js";
import { callRecordings as records, videoRecordings as videos } from "./calls.schema.js";

export type VideoRecording = typeof videos.$inferSelect;
export type Recording = typeof records.$inferSelect;

@Injectable()
export class CallsRepository {
  constructor(@InjectDrizzle() private readonly db: Database) {}

  current(id: string, conversationId: string) {
    return this.db.query.callRecordings.findFirst({
      where: and(eq(records.id, id), eq(records.conversationId, conversationId), visibleRecords(records)),
    });
  }

  claim({ actor, scope, peerTab, peerPairId, namespace }: Binding, retryAttemptId?: string) {
    const { conversationId } = scope;
    return this.db.transaction(async (tx) => {
      const [active] = await tx.select().from(conversations)
        .where(and(eq(conversations.id, conversationId), isNull(conversations.endedAt), visibleRecords(conversations)))
        .for("update");
      if (active?.mode !== "voice" && active?.mode !== "video") return;
      const current = await tx.query.callRecordings.findFirst({
        where: and(eq(records.conversationId, conversationId), visibleRecords(records)),
        orderBy: desc(records.id),
      });
      // Both controllers can press Retry. Only a request for the latest
      // expired attempt can start another window, once its room is gone.
      if (current && !current.retiredAt) return current;
      if (retryAttemptId && current?.id !== retryAttemptId) return current;
      const expired = current?.retryUntil && current.retryUntil.getTime() <= Date.now();
      if (expired && !retryAttemptId) return current;
      if (active.mode === "video") {
        await tx.insert(videos).values({ namespace, conversationId }).onConflictDoNothing();
      }
      const [saved] = await tx.insert(records).values({
        conversationId,
        elapsedMs: current?.elapsedMs ?? 0,
        retryUntil: !expired && current?.retryUntil ? current.retryUntil : new Date(Date.now() + retryMs),
        runtime: {
          actor, scope, peerTab, peerPairId, namespace, mode: active.mode, recovering: !!current,
          identities: [randomUUID(), randomUUID()], progress: {},
        },
        objectKey: `recordings/${conversationId}/${randomUUID()}.${active.mode === "video" ? "mp4" : "ogg"}`,
      }).onConflictDoNothing().returning();
      return saved;
    });
  }

  async heartbeat(id: string, side: "first" | "second", pulse: Pulse) {
    const [saved] = await this.db.update(records)
      .set({ runtime: sql`${records.runtime} || ${JSON.stringify({ [side]: pulse })}::jsonb` })
      .where(and(eq(records.id, id), visibleRecords(records), isNull(records.retiredAt)))
      .returning();
    return saved;
  }

  // A short database lease serializes provider calls across API instances. Never
  // hold a transaction open while waiting for LiveKit or object storage.
  lease(namespace: string, openingId?: string) {
    return this.db.update(records)
      .set({ leaseUntil: new Date(Date.now() + 10_000) })
      .where(and(visibleRecords(records), sql`${records.runtime}->>'namespace' = ${namespace}`,
        openingId === undefined ? undefined
          : and(eq(records.id, openingId), eq(records.status, "preparing"), isNull(records.roomSid)),
        or(isNull(records.leaseUntil), lt(records.leaseUntil, new Date()))))
      .returning();
  }

  async advance(record: Recording, changes: Partial<Pick<Recording,
    "roomSid" | "egressId" | "elapsedMs" | "status" | "retiredAt" | "retryUntil">>, progress: Progress, hold = false) {
    const [saved] = await this.db.update(records)
      .set({
        ...changes,
        leaseUntil: hold ? record.leaseUntil : progress.resultChecks
          ? new Date(Date.now() + Math.min(30_000, 1_000 * 2 ** (progress.resultChecks - 1))) : null,
        runtime: sql`${records.runtime} || ${JSON.stringify({ progress })}::jsonb`,
      })
      .where(and(eq(records.id, record.id), visibleRecords(records), eq(records.leaseUntil, record.leaseUntil!)))
      .returning();
    return saved;
  }

  list(conversationId: string) {
    return this.db.query.callRecordings.findMany({
      where: and(visibleRecords(records), eq(records.conversationId, conversationId)),
      orderBy: records.id,
    });
  }

  async finish(id: string, status: "complete" | "incomplete" | "failed") {
    const [saved] = await this.db.update(records)
      .set({ status, runtime: null, leaseUntil: null, retiredAt: sql`coalesce(${records.retiredAt}, statement_timestamp())` })
      .where(and(eq(records.id, id), visibleRecords(records), inArray(records.status, ["preparing", "active", "finalizing"])))
      .returning();
    return saved;
  }

  video(conversationId: string) {
    return this.db.query.videoRecordings.findFirst({
      where: and(eq(videos.conversationId, conversationId), visibleRecords(videos)),
    });
  }

  leaseVideo(namespace: string) {
    return this.db.transaction(async tx => {
      const unsettled = tx.select({ id: records.id }).from(records)
        .where(and(visibleRecords(records), eq(records.conversationId, videos.conversationId),
          inArray(records.status, ["preparing", "active", "finalizing"])));
      const [next] = await tx.select({ id: videos.id }).from(videos)
        .innerJoin(conversations, and(eq(conversations.id, videos.conversationId), visibleRecords(conversations)))
        .where(and(visibleRecords(videos), eq(videos.namespace, namespace), isNotNull(conversations.endedAt),
          inArray(videos.status, ["collecting", "finalizing"]), notExists(unsettled),
          or(isNull(videos.leaseUntil), lt(videos.leaseUntil, new Date()))))
        .orderBy(videos.id).limit(1).for("update", { of: videos, skipLocked: true });
      if (!next) return;
      const [leased] = await tx.update(videos).set({
        status: "finalizing", leaseUntil: new Date(Date.now() + 600_000), attempts: sql`${videos.attempts} + 1`,
      }).where(eq(videos.id, next.id)).returning();
      return leased;
    });
  }

  async settleVideo(video: VideoRecording, result?: {
    status: "complete" | "incomplete" | "failed"; objectKey: string | null;
  }) {
    const [settled] = await this.db.update(videos).set({
      ...result, leaseUntil: result ? null : new Date(Date.now() + Math.min(300_000, 1_000 * 2 ** video.attempts)),
    }).where(and(eq(videos.id, video.id), visibleRecords(videos), eq(videos.status, "finalizing"),
      eq(videos.leaseUntil, video.leaseUntil!), eq(videos.attempts, video.attempts))).returning();
    return settled;
  }

  async deleteVideo(id: string) {
    const [archived] = await this.db.update(videos).set({ deletedAt: sql`statement_timestamp()` })
      .where(and(eq(videos.id, id), visibleRecords(videos))).returning();
    return archived;
  }

  async restoreVideo(id: string) {
    const [restored] = await this.db.update(videos).set({ deletedAt: null })
      .where(and(eq(videos.id, id), visibleRecords(videos, "deleted"))).returning();
    return restored;
  }

  async delete(id: string) {
    const [archived] = await this.db.update(records)
      .set({ deletedAt: sql`statement_timestamp()` })
      .where(and(eq(records.id, id), visibleRecords(records)))
      .returning();
    return archived;
  }

  async restore(id: string) {
    const [restored] = await this.db.update(records)
      .set({ deletedAt: null })
      .where(and(eq(records.id, id), visibleRecords(records, "deleted")))
      .returning();
    return restored;
  }
}
