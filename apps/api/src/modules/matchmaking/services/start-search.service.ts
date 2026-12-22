import { ForbiddenException, Injectable } from "@nestjs/common";
import type { StartCommand, MatchReply } from "@ollu/contracts";
import type { IncomingHttpHeaders } from "node:http";
import { ResolveGuestService } from "../../guests/services/resolve-guest.service.js";
import { MatchmakingRepository } from "../matchmaking.repository.js";

@Injectable()
export class StartSearchService {
  constructor(
    private readonly resolveGuest: ResolveGuestService,
    private readonly matches: MatchmakingRepository,
  ) {}

  async execute(id: string, tab: string, headers: IncomingHttpHeaders, command: StartCommand): Promise<MatchReply> {
    const guest = await this.resolveGuest.execute(headers);
    if (guest?.id !== id) throw new ForbiddenException();
    if (!guest.ageConfirmed) return { ok: false, reason: "age-required" };
    return this.matches.start(id, tab, command);
  }
}
