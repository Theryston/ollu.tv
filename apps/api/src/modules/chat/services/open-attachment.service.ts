import { Injectable } from "@nestjs/common";
import type { OpenAttachment } from "@ollu/contracts";
import type { MatchActor } from "../../matchmaking/match-actor.js";
import { AuthorizeConversationService } from "../../matchmaking/services/authorize-conversation.service.js";
import { AttachmentStorage } from "../attachment-storage.js";
import { ChatRepository } from "../chat.repository.js";

@Injectable()
export class OpenAttachmentService {
  constructor(
    private readonly authorize: AuthorizeConversationService,
    private readonly messages: ChatRepository,
    private readonly storage: AttachmentStorage,
  ) {}

  async execute(actor: MatchActor, input: OpenAttachment) {
    const active = await this.authorize.execute(actor, input);
    if (!active) return;
    const row = await this.messages.findAttachment(active.peerId, input);
    if (!row?.attachmentKey || !row.attachmentType) return;
    const data = await this.storage.read(row.attachmentKey);
    if (!data || data.length !== row.attachmentBytes) return;
    if (row.viewOnce && !await this.messages.serve(active.peerId, input)) return;
    if (!await this.authorize.execute(actor, input)) return;
    return { data, type: row.attachmentType };
  }
}
