import { type ArgumentsHost, Catch, type ExceptionFilter, Module } from "@nestjs/common";
import { APP_FILTER } from "@nestjs/core";
import type { RateLimit } from "@ollu/contracts";
import type { ServerResponse } from "node:http";
import { RateLimitExceeded, RateLimitsRepository } from "./rate-limits.repository.js";

@Catch(RateLimitExceeded)
class RetryFilter implements ExceptionFilter {
  catch(error: RateLimitExceeded, host: ArgumentsHost) {
    const response = host.switchToHttp().getResponse<ServerResponse>();
    const body: RateLimit = { reason: "rate-limited", retryAfterSeconds: error.seconds };
    response.writeHead(429, {
      "Content-Type": "application/json",
      "Cache-Control": "private, no-store",
      "Retry-After": error.seconds,
    }).end(JSON.stringify(body));
  }
}

@Module({
  providers: [RateLimitsRepository, { provide: APP_FILTER, useClass: RetryFilter }],
  exports: [RateLimitsRepository],
})
export class RateLimitsModule {}
