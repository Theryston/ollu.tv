import { Injectable, type OnModuleDestroy } from "@nestjs/common";
import { matchReplySchema, matchViewSchema, type StartCommand, type MatchReply, type MatchView } from "@ollu/contracts";
import { Redis } from "ioredis";
import { randomUUID } from "node:crypto";
import { z } from "zod";
import { AppConfig } from "../../config/config.module.js";
import { cancel, changes, start } from "./search.js";

const record = z.object({
  status: z.string(), version: z.number(), group: z.unknown(), tab: z.string(),
  startedAt: z.number(), searchId: z.string(),
});

function project(value: string, tab: string): MatchView {
  const state = record.parse(JSON.parse(value));
  return matchViewSchema.parse({
    status: state.status, version: state.version, group: state.group, controls: state.tab === tab,
    searchId: state.searchId, startedAt: state.startedAt,
  });
}

@Injectable()
export class MatchmakingRepository implements OnModuleDestroy {
  private readonly redis: Redis;
  private readonly prefix: string;
  private readonly presence: string;

  constructor(config: AppConfig) {
    this.prefix = `${config.presenceNamespace}:match:`;
    this.presence = `${config.presenceNamespace}:presence:`;
    this.redis = new Redis(config.redisUrl, {
      commandTimeout: 2_000, maxRetriesPerRequest: 1, enableAutoPipelining: true,
    });
    this.redis.on("error", () => {});
  }

  start(id: string, tab: string, { version, group }: StartCommand) {
    return this.command(start, id, tab, version, group.countryRoom, group.mode, randomUUID());
  }

  cancel(id: string, tab: string, searchId?: string) {
    return this.command(cancel, id, tab, ...(searchId ? [searchId] : []));
  }

  async changes(visitors: { id: string; tab: string; version?: number }[]) {
    const result = await this.redis.eval(changes, 1, this.prefix,
      ...visitors.flatMap(({ id, version }) => [id, version ?? -1]));
    return z.array(z.tuple([z.int(), z.int(), z.string().nullable()])).parse(result)
      .map(([index, version, value]) => {
        const view: MatchView = value
          ? project(value, visitors[index]!.tab)
          : { status: "idle", version };
        return { index, view };
      });
  }

  private async command(script: string, id: string, tab: string, ...args: (string | number)[]): Promise<MatchReply> {
    const result = await this.redis.eval(script, 2, this.prefix, this.presence, id, tab, ...args);
    if (typeof result === "number") return { ok: true, view: { status: "idle", version: result } };
    if (typeof result === "string" && result.startsWith("{")) return { ok: true, view: project(result, tab) };
    return matchReplySchema.parse({ ok: false, reason: result });
  }

  onModuleDestroy() {
    this.redis.disconnect();
  }
}
