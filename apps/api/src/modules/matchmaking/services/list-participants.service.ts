import { Injectable } from "@nestjs/common";
import { MatchmakingRepository } from "../matchmaking.repository.js";

@Injectable()
export class ListParticipantsService {
  constructor(private readonly matches: MatchmakingRepository) {}

  execute() {
    return this.matches.participants();
  }
}
