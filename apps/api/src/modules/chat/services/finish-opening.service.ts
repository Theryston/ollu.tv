import { Injectable } from "@nestjs/common";
import type { FinishOpening } from "@ollu/contracts";
import type { MatchActor } from "../../matchmaking/match-actor.js";
import { AuthorizeConversationService } from "../../matchmaking/services/authorize-conversation.service.js";
import { ChatRepository } from "../chat.repository.js";

@Injectable()
export class FinishOpeningService {
  constructor(
    private readonly authorize: AuthorizeConversationService,
    private readonly messages: ChatRepository,
  ) {}

  async execute(actor: MatchActor, input: FinishOpening) {
    const active = await this.authorize.execute(actor, input);
    if (!active || !await this.messages.finishOpening(active.peerId, input)) return false;
    return !!await this.authorize.execute(actor, input);
  }
}
