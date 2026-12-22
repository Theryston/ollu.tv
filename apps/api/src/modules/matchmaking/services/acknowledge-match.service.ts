import { Injectable } from "@nestjs/common";
import type { MatchReply } from "@ollu/contracts";
import { MatchmakingRepository } from "../matchmaking.repository.js";
import { CheckMatchAccessService } from "./check-match-access.service.js";

@Injectable()
export class AcknowledgeMatchService {
  constructor(
    private readonly matches: MatchmakingRepository,
    private readonly access: CheckMatchAccessService,
  ) {}

  async execute(id: string, tab: string, attemptId: string): Promise<MatchReply> {
    const peer = await this.matches.peer(id, attemptId);
    if (!peer) return { ok: false, reason: "stale" };
    const [allowed, peerAllowed] = await Promise.all([
      this.access.execute(id), this.access.execute(peer),
    ]);
    return this.matches.acknowledge(id, tab, attemptId, peer, allowed, peerAllowed);
  }
}
