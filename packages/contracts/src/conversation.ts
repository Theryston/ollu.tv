import { z } from "zod";

// The Conversation survives a transfer. The command identifier does not.
export const conversationScopeSchema = z.strictObject({
  conversationId: z.uuidv7(),
  pairId: z.uuid(),
});
export type ConversationScope = z.infer<typeof conversationScopeSchema>;
