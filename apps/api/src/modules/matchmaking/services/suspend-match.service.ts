import { Injectable } from "@nestjs/common";
import type { MatchActor } from "../match-actor.js";
import { MatchmakingRepository } from "../matchmaking.repository.js";

@Injectable()
export class SuspendMatchService {
  constructor(private readonly matches: MatchmakingRepository) {}

  execute(actor: MatchActor) {
    return this.matches.disconnect(actor);
  }
}
