import { Injectable } from "@nestjs/common";
import { randomBytes } from "node:crypto";
import type { IncomingHttpHeaders } from "node:http";
import { UsersRepository } from "../../users/users.repository.js";
import { ResolveGuestService, tokenHash } from "./resolve-guest.service.js";

@Injectable()
export class OpenSessionService {
  constructor(
    private readonly resolveGuest: ResolveGuestService,
    private readonly users: UsersRepository,
  ) {}

  async execute(headers: IncomingHttpHeaders) {
    if (await this.resolveGuest.execute(headers)) return null;
    const token = randomBytes(32).toString("base64url");
    await this.users.create({ isGuest: true, guestTokenHash: tokenHash(token) });
    return token;
  }
}
