import { Injectable } from "@nestjs/common";
import { MatchmakingRepository } from "../matchmaking.repository.js";

@Injectable()
export class EndReportedMatchService {
  constructor(private readonly matches: MatchmakingRepository) {}

  execute(guestId: string, conversationId: string) {
    return this.matches.endReported(guestId, conversationId);
  }
}
