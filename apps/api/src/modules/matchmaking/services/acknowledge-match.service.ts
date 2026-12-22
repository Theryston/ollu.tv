import { Injectable } from "@nestjs/common";
import type { MatchReply } from "@ollu/contracts";
import type { MatchActor } from "../match-actor.js";
import { MatchmakingRepository } from "../matchmaking.repository.js";
import { CheckMatchAccessService } from "./check-match-access.service.js";

@Injectable()
export class AcknowledgeMatchService {
  constructor(
    private readonly matches: MatchmakingRepository,
    private readonly access: CheckMatchAccessService,
  ) {}

  async execute(actor: MatchActor, attemptId: string): Promise<MatchReply> {
    const peer = await this.matches.peer(actor.id, attemptId);
    if (!peer) return { ok: false, reason: "stale" };
    const [allowed, peerAllowed] = await Promise.all([
      this.access.execute(actor.id), this.access.execute(peer),
    ]);
    return this.matches.acknowledge(actor, attemptId, peer, allowed, peerAllowed);
  }
}
