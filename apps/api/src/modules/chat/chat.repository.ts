import { Injectable } from "@nestjs/common";
import { InjectDrizzle } from "@nestjs/drizzle";
import type { AcknowledgeMessages, ChatAttachment, ChatHistory, ChatSend, OpenAttachment } from "@ollu/contracts";
import { and, eq, gt, inArray, isNull, max, or, sql } from "drizzle-orm";
import { conversations } from "../conversations/conversations.schema.js";
import type { Database } from "../database/database.module.js";
import { visibleRecords } from "../database/record-visibility.js";
import { messages } from "./chat.schema.js";

export type Attachment = {
  attachmentKey: string;
  attachmentType: ChatAttachment["type"];
  attachmentBytes: number;
  attachmentDigest: string;
};

@Injectable()
export class ChatRepository {
  constructor(@InjectDrizzle() private readonly db: Database) {}

  save(senderId: string, { conversationId, clientId, text }: ChatSend, attachment?: Attachment) {
    return this.db.transaction(async (tx) => {
      // Serialize writes for one Conversation, including its closing transition.
      const [active] = await tx.select({ id: conversations.id }).from(conversations)
        .where(and(eq(conversations.id, conversationId), isNull(conversations.endedAt), visibleRecords(conversations),
          or(eq(conversations.firstGuestId, senderId), eq(conversations.secondGuestId, senderId))))
        .for("update");
      if (!active) return;
      const sameConversation = eq(messages.conversationId, conversationId);
      // A retry must not resurrect archived content or silently change the original send.
      const prior = await tx.query.messages.findFirst({
        where: and(sameConversation, eq(messages.senderId, senderId), eq(messages.clientId, clientId)),
      });
      if (prior) return prior.deletedAt ? undefined : prior;
      // Never reassign a sequence occupied by an archived record.
      const [tail] = await tx.select({ last: max(messages.sequence) }).from(messages).where(sameConversation);
      const [saved] = await tx.insert(messages).values({
        conversationId, senderId, clientId, text, ...attachment, sequence: (tail?.last ?? 0) + 1,
        createdAt: sql`statement_timestamp()`, updatedAt: sql`statement_timestamp()`,
      }).returning();
      return saved;
    });
  }

  acknowledge(senderId: string, { conversationId, ids, receipt }: AcknowledgeMessages) {
    return this.db.transaction(async (tx) => {
      const [active] = await tx.select({ id: conversations.id }).from(conversations)
        .where(and(eq(conversations.id, conversationId), isNull(conversations.endedAt), visibleRecords(conversations)))
        .for("share");
      if (!active) return;
      const selected = and(visibleRecords(messages), eq(messages.conversationId, conversationId),
        eq(messages.senderId, senderId), inArray(messages.id, ids));
      // Lock overlapping batches in the same order. Reject the whole batch if any id is out of scope.
      const rows = await tx.select({ sequence: messages.sequence }).from(messages)
        .where(selected).orderBy(messages.sequence).for("update");
      if (rows.length !== new Set(ids).size) return;
      await tx.update(messages).set({ receipt }).where(and(selected,
        inArray(messages.receipt, receipt === "read" ? ["saved", "delivered"] : ["saved"])));
      return rows[0]?.sequence;
    });
  }

  list({ conversationId, after }: ChatHistory, limit: number) {
    return this.db.query.messages.findMany({
      where: and(visibleRecords(messages), eq(messages.conversationId, conversationId), gt(messages.sequence, after)),
      orderBy: messages.sequence,
      limit,
    });
  }

  findAttachment({ conversationId, messageId }: OpenAttachment) {
    return this.db.query.messages.findFirst({
      where: and(visibleRecords(messages), eq(messages.conversationId, conversationId), eq(messages.id, messageId)),
      columns: { attachmentKey: true, attachmentType: true, attachmentBytes: true },
    });
  }

  async delete(id: string) {
    const [archived] = await this.db.update(messages)
      .set({ deletedAt: sql`statement_timestamp()` })
      .where(and(eq(messages.id, id), visibleRecords(messages)))
      .returning();
    return archived;
  }

  async restore(id: string) {
    const [restored] = await this.db.update(messages)
      .set({ deletedAt: null })
      .where(and(eq(messages.id, id), visibleRecords(messages, "deleted")))
      .returning();
    return restored;
  }
}
