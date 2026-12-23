import { Injectable } from "@nestjs/common";
import { InjectDrizzle } from "@nestjs/drizzle";
import type {
  AcknowledgeMessages, ChatAttachment, ChatHistory, ChatSend, FinishOpening, OpenAttachment, ReserveAttachment,
} from "@ollu/contracts";
import { and, eq, exists, gt, inArray, isNotNull, isNull, lte, max, ne, or, sql } from "drizzle-orm";
import { createHash, randomUUID } from "node:crypto";
import { conversations } from "../conversations/conversations.schema.js";
import type { Database } from "../database/database.module.js";
import { visibleRecords } from "../database/record-visibility.js";
import { messages, pendingAttachments as pending } from "./chat.schema.js";

export type Attachment = {
  attachmentKey: string;
  attachmentType: ChatAttachment["type"];
  attachmentBytes: number;
  attachmentDigest: string;
};

// A confirmation can be retried by this controller without keeping a raw tab or Match command id in history.
function openingController({ tab, pairId }: ReserveAttachment) {
  return createHash("sha256").update(`${tab}:${pairId}`).digest("hex");
}

@Injectable()
export class ChatRepository {
  constructor(@InjectDrizzle() private readonly db: Database) {}

  async stageAttachment(namespace: string, conversationId: string) {
    const [upload] = await this.db.insert(pending).values({
      namespace, objectKey: `attachments/${conversationId}/${randomUUID()}`,
      discardAfter: sql`clock_timestamp() + interval '5 minutes'`,
    }).returning();
    return upload!;
  }

  claimDiscards(namespace: string, key?: string) {
    // This update waits for an uncertain COMMIT. A linked object leaves the
    // pending set atomically, even if the acknowledgement was lost.
    return this.db.update(pending).set({
      discarding: true, discardAfter: sql`clock_timestamp() + interval '1 minute'`,
    }).where(and(visibleRecords(pending), eq(pending.namespace, namespace),
      key ? eq(pending.objectKey, key) : lte(pending.discardAfter, sql`statement_timestamp()`)))
      .returning();
  }

  async discarded(id: string) {
    const [archived] = await this.db.update(pending).set({ deletedAt: sql`statement_timestamp()` })
      .where(and(eq(pending.id, id), eq(pending.discarding, true), visibleRecords(pending))).returning();
    return archived;
  }

  save(senderId: string, { conversationId, clientId, text }: ChatSend, attachment?: Attachment & { viewOnce?: boolean }) {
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
      if (attachment) {
        const [linked] = await tx.update(pending).set({ deletedAt: sql`statement_timestamp()` })
          .where(and(visibleRecords(pending), eq(pending.objectKey, attachment.attachmentKey), eq(pending.discarding, false)))
          .returning({ id: pending.id });
        if (!linked) return;
      }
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

  private viewOnceMessage(senderId: string, { conversationId, messageId }: ReserveAttachment) {
    const active = this.db.select({ id: conversations.id }).from(conversations)
      .where(and(eq(conversations.id, conversationId), isNull(conversations.endedAt), visibleRecords(conversations)))
      .for("share");
    return and(exists(active), visibleRecords(messages), eq(messages.conversationId, conversationId),
      eq(messages.id, messageId), eq(messages.senderId, senderId), eq(messages.viewOnce, true));
  }

  async reserve(senderId: string, input: ReserveAttachment) {
    const openingId = randomUUID();
    const controller = openingController(input);
    // A transfer or reconnect invalidates the previous controller, even if the tab later takes back control.
    const [reserved] = await this.db.update(messages).set({
      openingId, openingTab: controller, openingServed: false, openingPrepared: false,
      openingExpiresAt: sql`clock_timestamp() + interval '2 minutes'`,
    }).where(and(this.viewOnceMessage(senderId, input), isNull(messages.openedAt), or(isNull(messages.openingId),
      lte(messages.openingExpiresAt, sql`clock_timestamp()`),
      and(ne(messages.openingTab, controller), eq(messages.openingPrepared, false)))))
      .returning({ id: messages.id });
    if (reserved) return { openingId };
  }

  private currentOpening(senderId: string, input: ReserveAttachment, openingId: string) {
    return and(this.viewOnceMessage(senderId, input), eq(messages.openingId, openingId),
      eq(messages.openingTab, openingController(input)), gt(messages.openingExpiresAt, sql`clock_timestamp()`));
  }

  private downloadable(senderId: string, input: OpenAttachment, openingId: string) {
    return and(this.currentOpening(senderId, input, openingId), isNull(messages.openedAt), eq(messages.openingServed, false));
  }

  async serve(senderId: string, input: OpenAttachment) {
    if (!input.openingId) return;
    const [served] = await this.db.update(messages).set({ openingServed: true })
      .where(this.downloadable(senderId, input, input.openingId))
      .returning({ id: messages.id });
    return served;
  }

  async finishOpening(senderId: string, input: FinishOpening) {
    const display = input.action === "display";
    const opening = this.currentOpening(senderId, input, input.openingId);
    if (input.action === "prepare") {
      // A decoded frame can only be shown by this opening. A superseding controller
      // must wait for cancellation or expiry, even after a lost prepare reply.
      const [prepared] = await this.db.update(messages).set({
        openingPrepared: true, openingExpiresAt: sql`clock_timestamp() + interval '30 seconds'`,
      }).where(and(opening, isNull(messages.openedAt), eq(messages.openingServed, true)))
        .returning({ id: messages.id });
      return prepared;
    }
    const [updated] = await this.db.update(messages).set(display ? {
      openedAt: sql`clock_timestamp()`, openingExpiresAt: sql`clock_timestamp() + interval '30 seconds'`,
    } : {
      openingId: null, openingTab: null, openingExpiresAt: null, openingServed: false, openingPrepared: false,
    }).where(and(opening, isNull(messages.openedAt), display ? eq(messages.openingServed, true) : undefined))
      .returning({ id: messages.id });
    if (updated || !display) return updated;

    // A lost HTTP response can be confirmed again, without spending another opening or extending its deadline.
    const [confirmed] = await this.db.select({ id: messages.id }).from(messages)
      .where(and(opening, isNotNull(messages.openedAt)));
    return confirmed;
  }

  async findAttachment(senderId: string, input: OpenAttachment) {
    const selected = input.openingId
      ? this.downloadable(senderId, input, input.openingId)
      : and(visibleRecords(messages), eq(messages.conversationId, input.conversationId),
        eq(messages.id, input.messageId), eq(messages.viewOnce, false));
    const [row] = await this.db.select({
      attachmentKey: messages.attachmentKey, attachmentType: messages.attachmentType,
      attachmentBytes: messages.attachmentBytes, viewOnce: messages.viewOnce,
    }).from(messages).where(selected);
    return row;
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
