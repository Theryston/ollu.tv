import type { IncomingMessage } from "node:http";
import { Injectable } from "@nestjs/common";
import { RequireConfirmedGuestService } from "./require-confirmed-guest.service.js";
import type { MatchActor } from "../match-actor.js";
import { MatchmakingRepository } from "../matchmaking.repository.js";

@Injectable()
export class NextMatchService {
  constructor(
    private readonly matches: MatchmakingRepository,
    private readonly access: RequireConfirmedGuestService,
  ) {}

  async execute(actor: MatchActor, pairId: string, request: IncomingMessage, fingerprint?: string | null) {
    await this.access.execute(actor.id);
    return this.matches.next(actor, pairId, request, fingerprint);
  }
}
