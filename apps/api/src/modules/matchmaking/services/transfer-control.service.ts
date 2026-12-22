import { Injectable } from "@nestjs/common";
import { RequireConfirmedGuestService } from "./require-confirmed-guest.service.js";
import type { MatchActor } from "../match-actor.js";
import { MatchmakingRepository } from "../matchmaking.repository.js";

@Injectable()
export class TransferControlService {
  constructor(
    private readonly matches: MatchmakingRepository,
    private readonly access: RequireConfirmedGuestService,
  ) {}

  async execute(actor: MatchActor, version: number) {
    await this.access.execute(actor.id);
    return this.matches.transfer(actor, version);
  }
}
