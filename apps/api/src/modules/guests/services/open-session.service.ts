import { ConflictException, ForbiddenException, Injectable } from "@nestjs/common";
import type { GuestRecognition, OpenGuestSession } from "@ollu/contracts";
import { parseCookie } from "cookie";
import { randomBytes } from "node:crypto";
import type { IncomingMessage } from "node:http";
import { RateLimitsRepository } from "../../rate-limits/rate-limits.repository.js";
import { SignalsRepository } from "../../signals/signals.repository.js";
import { UsersRepository } from "../../users/users.repository.js";
import { guestCookie, ResolveGuestService, tokenHash } from "./resolve-guest.service.js";

@Injectable()
export class OpenSessionService {
  constructor(
    private readonly resolveGuest: ResolveGuestService,
    private readonly limits: RateLimitsRepository,
    private readonly users: UsersRepository,
    private readonly signals: SignalsRepository,
  ) {}

  async execute(
    request: IncomingMessage,
    recognition: GuestRecognition | undefined,
    issueCookie: (token: string) => void,
  ): Promise<OpenGuestSession> {
    const guest = await this.resolveGuest.execute(request.headers, "session");
    const cookie = parseCookie(request.headers.cookie ?? "")[guestCookie];
    if (guest && cookie) return this.ready(tokenHash(cookie), guest.ageConfirmed, recognition);

    const previous = recognition?.browserKey
      ? await this.signals.recognize(recognition.fingerprint, recognition.browserKey)
      : null;
    const token = randomBytes(32).toString("base64url");
    const hash = tokenHash(token);
    if (!previous) {
      await this.limits.newGuest(request);
      await this.users.create({ isGuest: true, guestTokenHash: hash });
      issueCookie(token);
      return this.ready(hash, false, recognition);
    }

    // Concurrent restores must never replace a newer token or create another Guest.
    if (!await this.users.rotateGuestToken(previous.hash, hash)) throw new ConflictException();
    issueCookie(token);
    try {
      const restored = await this.resolveGuest.execute({ cookie: guestCookie + "=" + token }, "session");
      if (!restored) throw new ConflictException();
      return this.ready(hash, restored.ageConfirmed, recognition);
    } catch (error) {
      if (error instanceof ForbiddenException) await this.signals.retainBannedBrowser(previous.binding, hash);
      throw error;
    }
  }

  private async ready(hash: string, ageConfirmed: boolean, recognition?: GuestRecognition): Promise<OpenGuestSession> {
    const session = { status: "ready", ageConfirmed } as const;
    if (!recognition) return session;
    const browserKey = await this.signals.rememberBrowser(hash, recognition.fingerprint);
    return { ...session, browserKey };
  }
}
