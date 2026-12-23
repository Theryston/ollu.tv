import { z } from "zod";
import { conversationScopeSchema } from "./conversation.ts";

export const chatTextLimit = 2_000;
// Count code points so a supplementary-plane emoji occupies one character.
export const chatTextSchema = z.string().transform(text => text.replace(/\r\n?/g, "\n")).refine((text) =>
  text.length <= chatTextLimit * 2 && [...text].length <= chatTextLimit &&
  !!text.trim() && !text.includes("\0") && !/\p{Surrogate}/u.test(text));

export const chatSendSchema = conversationScopeSchema.extend({
  clientId: z.uuid(),
  text: chatTextSchema,
});
export type ChatSend = z.infer<typeof chatSendSchema>;

export const photoLimit = 10 * 1024 * 1024;
// Validated delivery formats. The composer and API can convert other input formats.
export const photoTypes = ["image/jpeg", "image/png", "image/webp", "image/gif", "image/avif"] as const;
export const videoDurationLimit = 120;
export const videoLimit = 100 * 1024 * 1024;
export const videoTypes = ["video/webm", "video/mp4"] as const;
const previewPrefix = "data:image/webp;base64,";
const base64 = z.base64();
const preview = z.string().max(256, { abort: true }).startsWith(previewPrefix).refine((value) => {
  const encoded = value.slice(previewPrefix.length);
  if (!base64.safeParse(encoded).success) return false;
  const data = atob(encoded);
  // Simple lossy WebP, with a VP8 key frame and little-endian width and height of four pixels.
  return data.startsWith("RIFF") && data.slice(8, 16) === "WEBPVP8 " &&
    data.slice(23, 30) === "\x9d\x01\x2a\x04\x00\x04\x00";
});
const viewing = {
  viewOnce: z.literal(true).optional(),
  opened: z.literal(true).optional(),
  preview: preview.optional(),
};
const photo = z.strictObject({
  ...viewing,
  type: z.enum(photoTypes),
  bytes: z.int().positive().max(photoLimit),
});
const attachment = z.discriminatedUnion("type", [
  photo, z.strictObject({ ...viewing, type: z.enum(videoTypes), bytes: z.int().positive().max(videoLimit) }),
]).refine((file) => !file.preview || (file.viewOnce && !file.opened));
export type ChatAttachment = z.infer<typeof attachment>;
const tab = z.string().min(1).max(128);
const caption = z.union([z.literal(""), chatTextSchema]);
export const uploadAttachmentSchema = chatSendSchema.extend({ tab, text: caption, viewOnce: z.literal("true").optional() });
export type UploadAttachment = z.infer<typeof uploadAttachmentSchema>;
export const reserveAttachmentSchema = conversationScopeSchema.extend({ tab, messageId: z.uuidv7() });
export type ReserveAttachment = z.infer<typeof reserveAttachmentSchema>;
export const reservedOpeningSchema = z.strictObject({ openingId: z.uuidv4() });
export type ReservedOpening = z.infer<typeof reservedOpeningSchema>;
export const openAttachmentSchema = reserveAttachmentSchema.extend({ openingId: z.uuidv4().optional() });
export type OpenAttachment = z.infer<typeof openAttachmentSchema>;
export const finishOpeningSchema = reserveAttachmentSchema.extend({
  ...reservedOpeningSchema.shape, action: z.enum(["prepare", "display", "release"]),
});
export type FinishOpening = z.infer<typeof finishOpeningSchema>;
export const finishOpeningReplySchema = z.strictObject({ ok: z.literal(true) });
export type FinishOpeningReply = z.infer<typeof finishOpeningReplySchema>;

const receipt = z.enum(["saved", "delivered", "read"]);
export type ChatReceipt = z.infer<typeof receipt>;

const message = z.strictObject({
  id: z.uuidv7(),
  conversationId: z.uuidv7(),
  sequence: z.int().positive(),
  receipt,
  createdAt: z.iso.datetime(),
  text: caption,
  attachment: attachment.optional(),
}).refine((value) => !!value.text || !!value.attachment);
const ownMessage = message.safeExtend({ from: z.literal("self"), clientId: z.uuid() })
  .refine((value) => !value.attachment?.preview);
export const chatMessageSchema = z.discriminatedUnion("from", [
  ownMessage, message.safeExtend({ from: z.literal("partner") }),
]);
export type ChatMessage = z.infer<typeof chatMessageSchema>;

export const chatChangedSchema = conversationScopeSchema.pick({ conversationId: true }).extend({
  after: z.int().nonnegative().optional(),
});
export const receiptBatchSize = 100;
export const acknowledgeMessagesSchema = conversationScopeSchema.extend({
  ids: z.array(z.uuidv7()).min(1).max(receiptBatchSize),
  receipt: receipt.exclude(["saved"]),
});
export type AcknowledgeMessages = z.infer<typeof acknowledgeMessagesSchema>;
export const chatHistorySchema = conversationScopeSchema.extend({ after: z.int().nonnegative() });
export type ChatHistory = z.infer<typeof chatHistorySchema>;

const failure = z.strictObject({ ok: z.literal(false), reason: z.enum(["invalid", "stale", "unavailable"]) });
export const acknowledgeMessagesReplySchema = z.discriminatedUnion("ok", [
  z.strictObject({ ok: z.literal(true) }), failure,
]);
export type AcknowledgeMessagesReply = z.infer<typeof acknowledgeMessagesReplySchema>;
export const chatSendReplySchema = z.discriminatedUnion("ok", [
  z.strictObject({ ok: z.literal(true), message: ownMessage }), failure,
]);
export type ChatSendReply = z.infer<typeof chatSendReplySchema>;
export const chatHistoryReplySchema = z.discriminatedUnion("ok", [
  z.strictObject({ ok: z.literal(true), messages: z.array(chatMessageSchema), more: z.boolean() }), failure,
]);
export type ChatHistoryReply = z.infer<typeof chatHistoryReplySchema>;
