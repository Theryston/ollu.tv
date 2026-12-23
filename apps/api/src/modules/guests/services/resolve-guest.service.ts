import { ForbiddenException, Injectable } from "@nestjs/common";
import type { GuestBan } from "@ollu/contracts";
import { parseCookie } from "cookie";
import { createHash } from "node:crypto";
import type { IncomingHttpHeaders } from "node:http";
import { AppConfig } from "../../../config/config.module.js";
import { UsersRepository } from "../../users/users.repository.js";

export const guestCookie = "ollu.guest";

export function tokenHash(token: string) {
  return createHash("sha256").update(token).digest("hex");
}

@Injectable()
export class ResolveGuestService {
  constructor(
    private readonly users: UsersRepository,
    private readonly config: AppConfig,
  ) {}

  async execute({ cookie, origin }: IncomingHttpHeaders, disclosure?: "session") {
    if (origin !== undefined && !this.config.webOrigins.includes(origin)) throw new ForbiddenException();
    const token = parseCookie(cookie ?? "")[guestCookie];
    if (token === undefined) return null;

    // An inaccessible identity must never be silently replaced with a new Guest.
    const hash = tokenHash(token);
    const guest = await this.users.accessibleGuest(hash);
    if (!guest && disclosure === "session") {
      const ban = await this.users.activeGuestBan(hash);
      if (ban) throw new ForbiddenException({
        reason: "banned", until: ban.until?.getTime() ?? null,
        ...(ban.banId && { banId: ban.banId }), ...(ban.appealed && { appealed: true }),
      } satisfies GuestBan);
    }
    if (!guest) throw new ForbiddenException();
    return guest;
  }
}
