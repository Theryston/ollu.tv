import { ForbiddenException, Injectable } from "@nestjs/common";
import type { StartCommand, MatchReply } from "@ollu/contracts";
import type { IncomingMessage } from "node:http";
import { ResolveGuestService } from "../../guests/services/resolve-guest.service.js";
import type { MatchActor } from "../match-actor.js";
import { MatchmakingRepository } from "../matchmaking.repository.js";

@Injectable()
export class StartSearchService {
  constructor(
    private readonly resolveGuest: ResolveGuestService,
    private readonly matches: MatchmakingRepository,
  ) {}

  async execute(actor: MatchActor, request: IncomingMessage, command: StartCommand): Promise<MatchReply> {
    const guest = await this.resolveGuest.execute(request.headers);
    if (guest?.id !== actor.id) throw new ForbiddenException();
    if (!guest.ageConfirmed) return { ok: false, reason: "age-required" };
    return this.matches.start(actor, command, request);
  }
}
