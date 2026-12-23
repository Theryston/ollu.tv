import type { ChatAttachment } from "@ollu/contracts";
import type { messages } from "./chat.schema.js";

// Neither private storage references nor an in-flight opening belong in chat history or send replies.
export function attachmentMetadata(row: typeof messages.$inferSelect, viewerId: string): { attachment?: ChatAttachment } {
  if (!row.attachmentType || !row.attachmentBytes) return {};
  const attachment: ChatAttachment = { type: row.attachmentType, bytes: row.attachmentBytes };
  if (row.viewOnce) {
    attachment.viewOnce = true;
    const expired = row.openingPrepared && (!row.openingExpiresAt || row.openingExpiresAt.getTime() <= Date.now());
    if (row.senderId !== viewerId && (row.openedAt || expired)) attachment.opened = true;
  }
  return { attachment };
}
