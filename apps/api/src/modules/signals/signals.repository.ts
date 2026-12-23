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

  private async installationKey() {
    // Concurrent workers use the same random installation key. Only the
    // derived value reaches the Search script or any Redis command.
    const candidate = randomBytes(32).toString("hex");
    return await this.redis.set(this.prefix + "installation", candidate, "NX", "GET") ?? candidate;
  }

  private binding(secret: string, fingerprint: string, browserKey: string) {
    const digest = createHmac("sha256", secret).update("recognition:" + browserKey + ":" + fingerprint).digest("hex");
    return this.prefix + "recognition:" + digest;
  }

  async recognize(fingerprint: string, browserKey: string) {
    const binding = this.binding(await this.installationKey(), fingerprint, browserKey);
    const hash = await this.redis.get(binding);
    return hash ? { binding, hash } : null;
  }

  async rememberBrowser(hash: string, fingerprint: string) {
    const secret = await this.installationKey();
    const browserKey = createHmac("sha256", secret).update("browser:" + hash).digest("hex");
    await this.redis.set(this.binding(secret, fingerprint, browserKey), hash, "PX", retention);
    return browserKey;
  }

  async retainBannedBrowser(binding: string, hash: string) {
    // A denied session cannot return a new browser key. Preserve its original expiry.
    await this.redis.set(binding, hash, "KEEPTTL", "XX");
  }

  async observation(id: string, fingerprint?: string | null) {
    const key = this.prefix + id;
    if (!fingerprint) return [key, unavailable] as const;
    const secret = await this.installationKey();
    return [key, createHmac("sha256", secret).update(fingerprint).digest("hex")] as const;
  }

  async active(guestIds: string[], at = Date.now(), requireLatest = false) {
    const entries = await Promise.all([...new Set(guestIds)].map(async (id) => {
      const fields = await this.redis.hgetall(this.prefix + id);
      const ids = Object.entries(fields)
        .filter(([signal, observed]) => signal !== unavailable && Number(observed) + retention > at)
        .map(([signal]) => signal);
      const missing = Number(fields[unavailable] ?? 0);
      if (requireLatest && missing && !ids.some(key => Number(fields[key]) > missing)) return [id, [] as string[]] as const;
      return [id, ids] as const;
    }));
    return new Map(entries);
  }

  onModuleDestroy() {
    this.redis.disconnect();
  }
}
