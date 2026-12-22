import { Injectable } from "@nestjs/common";
import { RequireConfirmedGuestService } from "./require-confirmed-guest.service.js";
import type { MatchActor } from "../match-actor.js";
import { MatchmakingRepository } from "../matchmaking.repository.js";

@Injectable()
export class ResumeMatchService {
  constructor(
    private readonly matches: MatchmakingRepository,
    private readonly access: RequireConfirmedGuestService,
  ) {}

  async execute(actor: MatchActor, resumeId: string) {
    await this.access.execute(actor.id);
    return this.matches.resume(actor, resumeId);
  }
}
