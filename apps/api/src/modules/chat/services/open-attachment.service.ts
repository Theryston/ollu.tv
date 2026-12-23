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
    if (!await this.authorize.execute(actor, input)) return;
    const row = await this.messages.findAttachment(input);
    if (!row?.attachmentKey || !row.attachmentType) return;
    const data = await this.storage.read(row.attachmentKey);
    if (!data || data.length !== row.attachmentBytes || !await this.authorize.execute(actor, input)) return;
    return { data, type: row.attachmentType };
  }
}
