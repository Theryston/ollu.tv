import { Injectable } from "@nestjs/common";
import type { AcknowledgeMessages, AcknowledgeMessagesReply } from "@ollu/contracts";
import type { MatchActor } from "../../matchmaking/match-actor.js";
import { AuthorizeConversationService } from "../../matchmaking/services/authorize-conversation.service.js";
import { ChatNotifications } from "../chat-notifications.js";
import { ChatRepository } from "../chat.repository.js";

@Injectable()
export class AcknowledgeMessagesService {
  constructor(
    private readonly authorize: AuthorizeConversationService,
    private readonly messages: ChatRepository,
    private readonly notifications: ChatNotifications,
  ) {}

  async execute(actor: MatchActor, command: AcknowledgeMessages): Promise<AcknowledgeMessagesReply> {
    const active = await this.authorize.execute(actor, command);
    if (!active) return { ok: false, reason: "stale" };
    const first = await this.messages.acknowledge(active.peerId, command);
    const current = await this.authorize.execute(actor, command);
    if (!current) return { ok: false, reason: "stale" };
    if (!first) return { ok: false, reason: "invalid" };
    await this.notifications.changed(current.peerTab, command.conversationId, first - 1);
    return { ok: true };
  }
}
