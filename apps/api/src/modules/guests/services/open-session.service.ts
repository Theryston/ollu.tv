import { Injectable } from "@nestjs/common";
import { randomBytes } from "node:crypto";
import type { IncomingMessage } from "node:http";
import { RateLimitsRepository } from "../../rate-limits/rate-limits.repository.js";
import { UsersRepository } from "../../users/users.repository.js";
import { ResolveGuestService, tokenHash } from "./resolve-guest.service.js";

@Injectable()
export class OpenSessionService {
  constructor(
    private readonly resolveGuest: ResolveGuestService,
    private readonly limits: RateLimitsRepository,
    private readonly users: UsersRepository,
  ) {}

  async execute(request: IncomingMessage) {
    const guest = await this.resolveGuest.execute(request.headers, "session");
    if (guest) return { token: null, ageConfirmed: guest.ageConfirmed };
    await this.limits.newGuest(request);
    const token = randomBytes(32).toString("base64url");
    await this.users.create({ isGuest: true, guestTokenHash: tokenHash(token) });
    return { token, ageConfirmed: false };
  }
}
