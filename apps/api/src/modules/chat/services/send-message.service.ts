import { Injectable } from "@nestjs/common";
import type { ChatSend, ChatSendReply } from "@ollu/contracts";
import type { MatchActor } from "../../matchmaking/match-actor.js";
import { AuthorizeConversationService } from "../../matchmaking/services/authorize-conversation.service.js";
import { ChatNotifications } from "../chat-notifications.js";
import { AttachmentStorage } from "../attachment-storage.js";
import { photoType } from "../photo.js";
import { videoType } from "../video.js";
import { attachmentMetadata } from "../attachment-metadata.js";
import { ChatRepository } from "../chat.repository.js";

@Injectable()
export class SendMessageService {
  constructor(
    private readonly authorize: AuthorizeConversationService,
    private readonly messages: ChatRepository,
    private readonly storage: AttachmentStorage,
    private readonly notifications: ChatNotifications,
  ) {}

  async execute(actor: MatchActor, command: ChatSend, file?: Buffer, viewOnce = false): Promise<ChatSendReply> {
    if (!await this.authorize.execute(actor, command)) return { ok: false, reason: "stale" };
    const type = file && (await photoType(file) ?? await videoType(file));
    if (file && !type) return { ok: false, reason: "invalid" };
    const attachment = file && type ? await this.storage.store(command.conversationId, type, file) : undefined;
    const allowed = !attachment || await this.authorize.execute(actor, command);
    const saved = allowed ? await this.messages.save(actor.id, command, attachment && { ...attachment, viewOnce }) : undefined;
    if (attachment && saved?.attachmentKey !== attachment.attachmentKey) {
      await this.storage.discard(attachment.attachmentKey);
    }
    const active = await this.authorize.execute(actor, command);
    if (!saved || !active) return { ok: false, reason: "stale" };
    if (saved.text !== command.text || saved.viewOnce !== viewOnce || saved.attachmentDigest !== (attachment?.attachmentDigest ?? null)) {
      return { ok: false, reason: "invalid" };
    }
    const { id, conversationId, sequence, receipt, clientId, text, createdAt } = saved;
    await this.notifications.changed(active.peerTab, conversationId);
    return { ok: true, message: {
      id, conversationId, sequence, receipt, clientId, text, createdAt: createdAt.toISOString(), from: "self",
      ...attachmentMetadata(saved, actor.id),
    } };
  }
}
