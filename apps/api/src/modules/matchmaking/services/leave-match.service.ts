import { Injectable } from "@nestjs/common";
import { RequireConfirmedGuestService } from "./require-confirmed-guest.service.js";
import type { MatchActor } from "../match-actor.js";
import { MatchmakingRepository } from "../matchmaking.repository.js";

@Injectable()
export class LeaveMatchService {
  constructor(
    private readonly matches: MatchmakingRepository,
    private readonly access: RequireConfirmedGuestService,
  ) {}

  async execute(actor: MatchActor, pairId: string) {
    await this.access.execute(actor.id);
    return this.matches.leave(actor, pairId);
  }
}
