import { Injectable } from "@nestjs/common";
import { RequireConfirmedGuestService } from "./require-confirmed-guest.service.js";
import type { MatchActor } from "../match-actor.js";
import { MatchmakingRepository } from "../matchmaking.repository.js";

@Injectable()
export class CancelSearchService {
  constructor(
    private readonly matches: MatchmakingRepository,
    private readonly access: RequireConfirmedGuestService,
  ) {}

  async execute(actor: MatchActor, searchId: string, resumeId?: string) {
    await this.access.execute(actor.id);
    return this.matches.cancel(actor, searchId, resumeId);
  }
}
