import { Injectable } from "@nestjs/common";
import type { ConversationScope } from "@ollu/contracts";
import { ConversationsRepository } from "../../conversations/conversations.repository.js";
import { CheckGuestAccessService } from "../../guests/services/check-guest-access.service.js";
import type { MatchActor } from "../match-actor.js";
import { MatchmakingRepository } from "../matchmaking.repository.js";

@Injectable()
export class AuthorizeConversationService {
  constructor(
    private readonly history: ConversationsRepository,
    private readonly access: CheckGuestAccessService,
    private readonly matches: MatchmakingRepository,
  ) {}

  async execute(actor: MatchActor, scope: ConversationScope) {
    const conversation = await this.history.findById(scope.conversationId);
    if (!conversation || conversation.endedAt) return;
    const { firstGuestId, secondGuestId, mode } = conversation;
    if (actor.id !== firstGuestId && actor.id !== secondGuestId) return;
    const peerId = actor.id === firstGuestId ? secondGuestId : firstGuestId;
    const [allowed, peerAllowed] = await Promise.all([
      this.access.execute(actor.id, true), this.access.execute(peerId, true),
    ]);
    if (!allowed || !peerAllowed) return;
    // Resolve both active controllers together after checking durable access.
    const peerTab = await this.matches.peerTab(actor, scope, peerId);
    if (peerTab) return { conversationId: conversation.id, mode, peerId, peerTab };
  }
}
