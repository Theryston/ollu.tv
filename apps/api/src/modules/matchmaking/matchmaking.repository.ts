import { SignalsRepository } from "../signals/signals.repository.js";
import { Injectable, type OnModuleDestroy } from "@nestjs/common";
import {
  matchReplySchema, matchViewSchema, modeSchema, reportLocationSchema, searchElapsedSchema,
  type ConversationScope, type StartCommand, type MatchReply, type MatchView,
} from "@ollu/contracts";
import type { IncomingMessage } from "node:http";
import { counter } from "../rate-limits/counter.js";
import { Redis } from "ioredis";
import { randomInt, randomUUID, randomUUIDv7 } from "node:crypto";
import { z } from "zod";
import { AppConfig } from "../../config/config.module.js";
import { ConversationsRepository } from "../conversations/conversations.repository.js";
import { endReasons } from "../conversations/conversations.schema.js";
import { ReportsRepository } from "../reports/reports.repository.js";
import type { MatchActor } from "./match-actor.js";
import { acknowledge, peerController } from "./confirmation.js";
import { pending, reserve } from "./reservation.js";
import { next } from "./next.js";
import { cancel, changes, endReported, leave, start } from "./search.js";
import { disconnect, resume } from "./recovery.js";
import { transfer } from "./transfer.js";

const encounter = z.strictObject({
  id: z.uuidv7(), firstGuestId: z.uuid(), secondGuestId: z.uuid(), mode: modeSchema,
  firstLocation: reportLocationSchema.optional(), secondLocation: reportLocationSchema.optional(),
  startedAt: z.int().positive().transform((time) => new Date(time)),
});
const transition = z.union([encounter, encounter.extend({
  endedAt: z.int().positive().transform((time) => new Date(time)),
  endReason: z.enum(endReasons),
})]);

const record = z.object({
  status: z.string(), version: z.number(), group: z.unknown(), tab: z.string(),
  resumeId: z.string().optional(), recoverUntil: z.number().optional(),
  startedAt: z.number(), searchId: z.string(), attemptId: z.string().optional(),
  conversation: encounter.optional(), peer: z.string().optional(), pairId: z.string().optional(), partner: z.unknown().optional(),
});

function project(state: z.infer<typeof record>, tab: string): MatchView {
  return matchViewSchema.parse({
    status: state.status, version: state.version, group: state.group, controls: state.tab === tab && !state.recoverUntil,
    ...(state.status === "connecting" && { attemptId: state.attemptId }),
    ...((state.status === "matched" || state.status === "reconnecting") && { partner: state.partner }),
    ...(state.conversation && { conversationId: state.conversation.id }),
    ...(state.pairId ? { pairId: state.pairId } : { searchId: state.searchId, startedAt: state.startedAt }),
  });
}

@Injectable()
export class MatchmakingRepository implements OnModuleDestroy {
  private readonly redis: Redis;
  private readonly prefix: string;
  private readonly presence: string;
  private readonly encounterAgeMs: number;

  constructor(
    private readonly config: AppConfig,
    private readonly history: ConversationsRepository,
    private readonly reports: ReportsRepository,
    private readonly signals: SignalsRepository,
  ) {
    this.encounterAgeMs = config.localTestEncounterAgeMs;
    this.prefix = `${config.presenceNamespace}:match:`;
    this.presence = `${config.presenceNamespace}:presence:`;
    this.redis = new Redis(config.redisUrl, {
      commandTimeout: 2_000, maxRetriesPerRequest: 1, enableAutoPipelining: true,
    });
    this.redis.on("error", () => {});
  }

  async participants() {
    // Check once per namespace, including Guests whose only worker stopped.
    if (!await this.redis.set(this.prefix + "access-check", "1", "PX", 400, "NX")) return [];
    const [active, denied] = await Promise.all([
      this.redis.hkeys(this.prefix + "states"),
      this.redis.smembers(this.prefix + "denied"),
    ]);
    return [...active, ...denied].filter((id) => !id.startsWith("simulation:"));
  }

  async start({ id, tab }: MatchActor, { version, group, fingerprint }: StartCommand, request: IncomingMessage) {
    return this.command(start, id, tab, version, group.countryRoom, group.mode, randomUUID(), randomUUID(),
      ...counter(this.config, "search", request), ...await this.signals.observation(id, fingerprint));
  }

  transfer({ id, tab }: MatchActor, version: number) {
    return this.command(transfer, id, tab, version, randomUUID(), randomUUID(), randomUUID());
  }

  disconnect({ id, tab }: MatchActor) {
    return this.redis.eval(disconnect, 2, this.prefix, this.presence, id, tab);
  }

  resume({ id, tab }: MatchActor, resumeId: string) {
    return this.command(resume, id, tab, resumeId, randomUUID());
  }

  cancel({ id, tab }: MatchActor, searchId: string, resumeId?: string) {
    return this.command(cancel, id, tab, searchId, resumeId ?? "");
  }

  async endReported(guestId: string, conversationId: string) {
    await this.redis.eval(endReported, 2, this.prefix, this.presence, guestId, conversationId);
    await this.persist(conversationId);
  }

  leave({ id, tab }: MatchActor, pairId: string) {
    return this.command(leave, id, tab, pairId);
  }

  async next({ id, tab }: MatchActor, pairId: string, request: IncomingMessage, fingerprint?: string | null) {
    return this.command(next, id, tab, pairId, randomUUID(),
      ...counter(this.config, "search", request), ...await this.signals.observation(id, fingerprint));
  }

  async peerController({ id, tab }: MatchActor, { pairId, conversationId }: ConversationScope, peerId: string) {
    const result = await this.redis.eval(peerController, 2, this.prefix, this.presence, id, tab, pairId, conversationId, peerId);
    if (!result) return;
    const [peerTab, peerPairId] = z.tuple([z.string(), z.uuid()]).parse(result);
    return { peerTab, peerPairId };
  }

  async peer(id: string, attemptId: string) {
    const value = await this.redis.hget(this.prefix + "states", id);
    if (!value) return;
    const state = record.parse(JSON.parse(value));
    if (state.status === "connecting" && state.attemptId === attemptId) return state.peer;
  }

  async acknowledge({ id, tab }: MatchActor, attemptId: string, peer: string, allowed: boolean, peerAllowed: boolean) {
    const result = await this.reports.withExclusions([id, peer], (excluded) =>
      this.redis.eval(acknowledge, 2, this.prefix, this.presence, id, tab, attemptId, peer, Number(allowed),
        Number(peerAllowed), randomUUID(), randomUUID(), this.encounterAgeMs, randomUUIDv7(),
        excluded[[id, peer].sort().join(":")] ?? 0));
    return this.reply(acknowledge, tab, result);
  }

  async pending() {
    return z.tuple([z.array(z.tuple([z.string(), z.int()])), z.array(z.string()), z.array(z.uuidv7())]).parse(
      await this.redis.eval(pending, 2, this.prefix, this.presence),
    );
  }

  reserve(arrivals: [string, number][], access: Record<string, boolean>) {
    return this.reports.withExclusions(Object.keys(access), (excluded) =>
      this.redis.eval(reserve, 2, this.prefix, this.presence, JSON.stringify(access), randomInt(2 ** 31),
        JSON.stringify(excluded), ...arrivals.flatMap(([id, version]) => [id, version, randomUUID(), randomUUID()])));
  }

  async changes(visitors: (MatchActor & { version?: number; responsive: boolean })[]) {
    const result = await this.redis.eval(changes, 2, this.prefix, this.presence,
      ...visitors.flatMap(({ id, tab, version, responsive }) => [id, version ?? -1, responsive ? tab : ""]));
    return z.array(z.tuple([z.int(), z.int(), z.string().nullable(), z.int()])).parse(result)
      .map(([index, version, value, now]) => {
        const view: MatchView = value === "origin-changed"
          ? { status: "idle", version, reason: value }
          : value ? project(record.parse(JSON.parse(value)), visitors[index]!.tab) : { status: "idle", version };
        const elapsed = "startedAt" in view ? searchElapsedSchema.parse(Math.max(0, now - view.startedAt)) : undefined;
        return { index, view, elapsed };
      });
  }

  async persist(id: string) {
    const key = this.prefix + "history";
    const pending = await this.redis.hget(key, id);
    if (!pending) return;
    await this.history.record(transition.parse(JSON.parse(pending)));
    // A late acknowledgment for the start must never erase a pending end.
    await this.redis.eval(`
      if redis.call("HGET", KEYS[1], ARGV[1]) == ARGV[2] then redis.call("HDEL", KEYS[1], ARGV[1]) end
    `, 1, key, id, pending);
  }

  private async command(script: string, id: string, tab: string, ...args: (string | number)[]): Promise<MatchReply> {
    const result = await this.redis.eval(script, 2, this.prefix, this.presence, id, tab, ...args);
    return this.reply(script, tab, result);
  }

  private async reply(script: string, tab: string, result: unknown): Promise<MatchReply> {
    if (Array.isArray(result) && result[0] === "rate-limited") {
      return matchReplySchema.parse({ ok: false, reason: result[0], retryAfterSeconds: result[1] });
    }
    if (Array.isArray(result)) {
      const [reply, ended] = z.tuple([z.union([z.string(), z.int()]), z.uuidv7().nullable()]).parse(result);
      if (ended) await this.persist(ended);
      result = reply;
    }
    if (typeof result === "number") return { ok: true, view: { status: "idle", version: result } };
    if (typeof result === "string" && result.startsWith("{")) {
      const state = record.parse(JSON.parse(result));
      if (state.conversation) await this.persist(state.conversation.id);
      const view = project(state, tab);
      // Only the acquiring tab receives the private capability, never observers or broadcasts.
      const acquired = script === transfer || script === resume ||
        ((script === start || script === next) && view.status === "searching");
      return acquired && state.tab === tab ? { ok: true, view, resumeId: state.resumeId } : { ok: true, view };
    }
    return matchReplySchema.parse({ ok: false, reason: result });
  }

  onModuleDestroy() {
    this.redis.disconnect();
  }
}
