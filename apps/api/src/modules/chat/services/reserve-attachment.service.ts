import { Injectable } from "@nestjs/common";
import type { ReserveAttachment } from "@ollu/contracts";
import type { MatchActor } from "../../matchmaking/match-actor.js";
import { AuthorizeConversationService } from "../../matchmaking/services/authorize-conversation.service.js";
import { ChatRepository } from "../chat.repository.js";

@Injectable()
export class ReserveAttachmentService {
  constructor(
    private readonly authorize: AuthorizeConversationService,
    private readonly messages: ChatRepository,
  ) {}

  async execute(actor: MatchActor, input: ReserveAttachment) {
    const active = await this.authorize.execute(actor, input);
    if (!active) return;
    const opening = await this.messages.reserve(active.peerId, input);
    if (opening && await this.authorize.execute(actor, input)) return opening;
  }
}
