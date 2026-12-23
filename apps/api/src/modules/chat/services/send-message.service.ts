import { Injectable } from "@nestjs/common";
import type { ChatSend, ChatSendReply } from "@ollu/contracts";
import type { MatchActor } from "../../matchmaking/match-actor.js";
import { AuthorizeConversationService } from "../../matchmaking/services/authorize-conversation.service.js";
import { ChatNotifications } from "../chat-notifications.js";
import { PendingUploads } from "../pending-uploads.js";
import { AttachmentStorage } from "../attachment-storage.js";
import { inspectPhoto } from "../photo.js";
import { inspectVideo } from "../video.js";
import { attachmentMetadata } from "../attachment-metadata.js";
import { ChatRepository } from "../chat.repository.js";

@Injectable()
export class SendMessageService {
  constructor(
    private readonly authorize: AuthorizeConversationService,
    private readonly messages: ChatRepository,
    private readonly uploads: PendingUploads,
    private readonly storage: AttachmentStorage,
    private readonly notifications: ChatNotifications,
  ) {}

  async execute(actor: MatchActor, command: ChatSend, file?: Buffer, viewOnce = false): Promise<ChatSendReply> {
    if (!await this.authorize.execute(actor, command)) return { ok: false, reason: "stale" };
    const media = file && (await inspectPhoto(file, viewOnce) ?? await inspectVideo(file, viewOnce));
    if (file && !media) return { ok: false, reason: "invalid" };
    const staged = media ? await this.uploads.stage(command.conversationId) : undefined;
    const attachment = staged && media ? await this.storage.store(staged.objectKey, media.type, media.data, file) : undefined;
    let saved;
    try {
      const allowed = !attachment || await this.authorize.execute(actor, command);
      if (allowed) saved = await this.messages.save(actor.id, command, attachment && {
        ...attachment, viewOnce, attachmentPreview: media?.preview,
      });
    } finally {
      if (attachment && saved?.attachmentKey !== attachment.attachmentKey) {
        await this.uploads.reconcile(attachment.attachmentKey);
      }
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
