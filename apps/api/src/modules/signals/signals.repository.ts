import { Injectable, type OnModuleDestroy } from "@nestjs/common";
import { Redis } from "ioredis";
import { createHmac, randomBytes } from "node:crypto";
import { AppConfig } from "../../config/config.module.js";

const retention = 30 * 86_400_000;
const unavailable = "unavailable";

// Run inside the Search transition. Rejected commands and idempotent retries
// cannot create observations or extend a previous field's lifetime.
export const recordSignal = `
local function observe(key, signal)
  redis.call("HSETEX", key, "PXAT", now + ${retention}, "FIELDS", 1, signal, now)
end
`;

@Injectable()
export class SignalsRepository implements OnModuleDestroy {
  private readonly redis: Redis;
  private readonly prefix: string;

  constructor(config: AppConfig) {
    this.prefix = `${config.presenceNamespace}:signals:`;
    this.redis = new Redis(config.redisUrl, {
      commandTimeout: 2_000, maxRetriesPerRequest: 1, enableAutoPipelining: true,
    });
    this.redis.on("error", () => {});
  }

  async observation(id: string, fingerprint?: string | null) {
    const key = this.prefix + id;
    if (!fingerprint) return [key, unavailable] as const;
    // Concurrent workers use the same random installation key. Only the
    // derived value reaches the Search script or any Redis command.
    const candidate = randomBytes(32).toString("hex");
    const secret = await this.redis.set(this.prefix + "installation", candidate, "NX", "GET") ?? candidate;
    return [key, createHmac("sha256", secret).update(fingerprint).digest("hex")] as const;
  }

  async active(guestIds: string[], at = Date.now()) {
    const entries = await Promise.all([...new Set(guestIds)].map(async (id) => {
      const fields = await this.redis.hgetall(this.prefix + id);
      const ids = Object.entries(fields)
        .filter(([signal, observed]) => signal !== unavailable && Number(observed) + retention > at)
        .map(([signal]) => signal);
      return [id, ids] as const;
    }));
    return new Map(entries);
  }

  onModuleDestroy() {
    this.redis.disconnect();
  }
}
