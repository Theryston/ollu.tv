import { Injectable } from "@nestjs/common";
import type { ChatSend, ChatSendReply } from "@ollu/contracts";
import type { MatchActor } from "../../matchmaking/match-actor.js";
import { AuthorizeConversationService } from "../../matchmaking/services/authorize-conversation.service.js";
import { ChatNotifications } from "../chat-notifications.js";
import { ChatRepository } from "../chat.repository.js";

@Injectable()
export class SendMessageService {
  constructor(
    private readonly authorize: AuthorizeConversationService,
    private readonly messages: ChatRepository,
    private readonly notifications: ChatNotifications,
  ) {}

  async execute(actor: MatchActor, command: ChatSend): Promise<ChatSendReply> {
    if (!await this.authorize.execute(actor, command)) return { ok: false, reason: "stale" };
    const saved = await this.messages.save(actor.id, command);
    const active = await this.authorize.execute(actor, command);
    if (!saved || !active) return { ok: false, reason: "stale" };
    if (saved.text !== command.text) return { ok: false, reason: "invalid" };
    const { id, conversationId, sequence, clientId, text, createdAt } = saved;
    await this.notifications.changed(active.peerTab, conversationId);
    return { ok: true, message: {
      id, conversationId, sequence, clientId, text, createdAt: createdAt.toISOString(), from: "self",
    } };
  }
}
