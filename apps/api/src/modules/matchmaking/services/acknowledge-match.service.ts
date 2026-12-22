import { Injectable } from "@nestjs/common";
import type { MatchReply } from "@ollu/contracts";
import { CheckGuestAccessService } from "../../guests/services/check-guest-access.service.js";
import { MatchmakingRepository } from "../matchmaking.repository.js";

@Injectable()
export class AcknowledgeMatchService {
  constructor(
    private readonly matches: MatchmakingRepository,
    private readonly access: CheckGuestAccessService,
  ) {}

  async execute(id: string, tab: string, attemptId: string): Promise<MatchReply> {
    const peer = await this.matches.peer(id, attemptId);
    if (!peer) return { ok: false, reason: "stale" };
    const [allowed, peerAllowed] = await Promise.all([
      this.access.execute(id, true), this.access.execute(peer, true),
    ]);
    return this.matches.acknowledge(id, tab, attemptId, peer, allowed, peerAllowed);
  }
}
