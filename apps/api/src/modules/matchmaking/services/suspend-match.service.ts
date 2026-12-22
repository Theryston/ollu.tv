import { Injectable } from "@nestjs/common";
import { MatchmakingRepository } from "../matchmaking.repository.js";

@Injectable()
export class SuspendMatchService {
  constructor(private readonly matches: MatchmakingRepository) {}

  execute(id: string, tab: string) {
    return this.matches.disconnect(id, tab);
  }
}
