import { ForbiddenException, Injectable } from "@nestjs/common";
import type { IncomingHttpHeaders } from "node:http";
import { ResolveGuestService } from "../../guests/services/resolve-guest.service.js";
import { PresenceRepository } from "../presence.repository.js";

@Injectable()
export class CheckPresenceTabService {
  constructor(
    private readonly resolveGuest: ResolveGuestService,
    private readonly presence: PresenceRepository,
  ) {}

  async execute(headers: IncomingHttpHeaders, tab: string) {
    const guest = await this.resolveGuest.execute(headers);
    if (!guest?.ageConfirmed) throw new ForbiddenException();
    return this.presence.ownsTab(guest.id, tab);
  }
}
