import { createHash } from "node:crypto";
import type { ChatAttachment, ReserveAttachment } from "@ollu/contracts";
import type { messages } from "./chat.schema.js";

type Controller = Pick<ReserveAttachment, "tab" | "pairId">;

// Bind the opening without keeping a raw tab or Match command id in history.
export function openingController({ tab, pairId }: Controller) {
  return createHash("sha256").update(`${tab}:${pairId}`).digest("hex");
}

// Neither private storage references nor an in-flight opening belong in chat history or send replies.
export function attachmentMetadata(
  row: typeof messages.$inferSelect, viewerId: string, controller?: Controller,
): { attachment?: ChatAttachment } {
  if (!row.attachmentType || !row.attachmentBytes) return {};
  const attachment: ChatAttachment = { type: row.attachmentType, bytes: row.attachmentBytes };
  if (row.viewOnce) {
    attachment.viewOnce = true;
    // Only the preparing controller can still cancel before display. A new tab
    // must never offer an opening it cannot claim, even before expiry.
    const unavailable = row.openingPrepared && (!row.openingExpiresAt || row.openingExpiresAt.getTime() <= Date.now() ||
      (controller && row.openingTab !== openingController(controller)));
    if (row.senderId !== viewerId) {
      if (row.openedAt || unavailable) attachment.opened = true;
      else if (row.attachmentPreview) attachment.preview = row.attachmentPreview;
    }
  }
  return { attachment };
}
