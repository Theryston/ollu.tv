import { Injectable } from "@nestjs/common";
import { MatchmakingRepository } from "../matchmaking.repository.js";

@Injectable()
export class LeaveMatchService {
  constructor(private readonly matches: MatchmakingRepository) {}

  execute(id: string, tab: string, pairId: string) {
    return this.matches.leave(id, tab, pairId);
  }
}
