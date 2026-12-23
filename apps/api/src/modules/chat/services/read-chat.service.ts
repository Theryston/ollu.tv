import { Injectable } from "@nestjs/common";
import type { ChatHistory, ChatHistoryReply } from "@ollu/contracts";
import type { MatchActor } from "../../matchmaking/match-actor.js";
import { AuthorizeConversationService } from "../../matchmaking/services/authorize-conversation.service.js";
import { attachmentMetadata } from "../attachment-metadata.js";
import { ChatRepository } from "../chat.repository.js";

const batch = 100;

@Injectable()
export class ReadChatService {
  constructor(
    private readonly authorize: AuthorizeConversationService,
    private readonly messages: ChatRepository,
  ) {}

  async execute(actor: MatchActor, input: ChatHistory): Promise<ChatHistoryReply> {
    if (!await this.authorize.execute(actor, input)) return { ok: false, reason: "stale" };
    const rows = await this.messages.list(input, batch + 1);
    if (!await this.authorize.execute(actor, input)) return { ok: false, reason: "stale" };
    return {
      ok: true, more: rows.length > batch,
      messages: rows.slice(0, batch).map((row) => ({
        id: row.id, conversationId: row.conversationId, sequence: row.sequence, receipt: row.receipt,
        text: row.text, createdAt: row.createdAt.toISOString(),
        ...attachmentMetadata(row, actor.id, { tab: actor.tab, pairId: input.pairId }),
        ...(row.senderId === actor.id ? { from: "self" as const, clientId: row.clientId } : { from: "partner" as const }),
      })),
    };
  }
}
