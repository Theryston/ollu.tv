import { Injectable, type OnModuleDestroy } from "@nestjs/common";
import { Redis } from "ioredis";
import type { IncomingMessage } from "node:http";
import { z } from "zod";
import { AppConfig } from "../../config/config.module.js";
import { counter, counterScript } from "./counter.js";

export class RateLimitExceeded extends Error {
  readonly seconds: number;

  constructor(seconds: number) {
    super("Rate limit exceeded.");
    this.seconds = seconds;
  }
}

@Injectable()
export class RateLimitsRepository implements OnModuleDestroy {
  private readonly redis: Redis;

  constructor(private readonly config: AppConfig) {
    this.redis = new Redis(config.redisUrl, { commandTimeout: 2_000, maxRetriesPerRequest: 1 });
    this.redis.on("error", () => {});
  }

  newGuest(request: IncomingMessage) {
    return this.enforce("guest", request);
  }

  checkSignIn(request: IncomingMessage) {
    return this.enforce("signIn", request, true);
  }

  failedSignIn(request: IncomingMessage) {
    return this.enforce("signIn", request);
  }

  private async enforce(operation: keyof AppConfig["limits"], request: IncomingMessage, checkOnly = false) {
    const result = await this.redis.eval(counterScript + "return retryAfter(KEYS[1], ARGV[1], ARGV[2], ARGV[3] == '1')",
      1, ...counter(this.config, operation, request), Number(checkOnly));
    const seconds = z.int().nonnegative().parse(result);
    if (seconds) throw new RateLimitExceeded(seconds);
  }

  onModuleDestroy() {
    this.redis.disconnect();
  }
}
