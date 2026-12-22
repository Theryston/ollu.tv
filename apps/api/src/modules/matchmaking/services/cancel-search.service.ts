import { Injectable } from "@nestjs/common";
import { MatchmakingRepository } from "../matchmaking.repository.js";

@Injectable()
export class CancelSearchService {
  constructor(private readonly matches: MatchmakingRepository) {}

  execute(id: string, tab: string, searchId?: string) {
    return this.matches.cancel(id, tab, searchId);
  }
}
