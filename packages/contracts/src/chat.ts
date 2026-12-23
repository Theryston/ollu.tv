import { z } from "zod";
import { conversationScopeSchema } from "./conversation.ts";

export const chatTextLimit = 2_000;
// Count code points so a supplementary-plane emoji occupies one character.
export const chatTextSchema = z.string().refine((text) =>
  text.length <= chatTextLimit * 2 && [...text].length <= chatTextLimit &&
  !!text.trim() && !text.includes("\0") && !/\p{Surrogate}/u.test(text));

export const chatSendSchema = conversationScopeSchema.extend({
  clientId: z.uuid(),
  text: chatTextSchema,
});
export type ChatSend = z.infer<typeof chatSendSchema>;

const message = z.strictObject({
  id: z.uuidv7(),
  conversationId: z.uuidv7(),
  sequence: z.int().positive(),
  createdAt: z.iso.datetime(),
  text: chatTextSchema,
});
const ownMessage = message.extend({ from: z.literal("self"), clientId: z.uuid() });
export const chatMessageSchema = z.discriminatedUnion("from", [
  ownMessage, message.extend({ from: z.literal("partner") }),
]);
export type ChatMessage = z.infer<typeof chatMessageSchema>;

export const chatChangedSchema = message.pick({ conversationId: true });
export const chatHistorySchema = conversationScopeSchema.extend({ after: z.int().nonnegative() });
export type ChatHistory = z.infer<typeof chatHistorySchema>;

const failure = z.strictObject({ ok: z.literal(false), reason: z.enum(["invalid", "stale", "unavailable"]) });
export const chatSendReplySchema = z.discriminatedUnion("ok", [
  z.strictObject({ ok: z.literal(true), message: ownMessage }), failure,
]);
export type ChatSendReply = z.infer<typeof chatSendReplySchema>;
export const chatHistoryReplySchema = z.discriminatedUnion("ok", [
  z.strictObject({ ok: z.literal(true), messages: z.array(chatMessageSchema), more: z.boolean() }), failure,
]);
export type ChatHistoryReply = z.infer<typeof chatHistoryReplySchema>;
