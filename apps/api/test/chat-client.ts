import type { TestContext } from "node:test";
import { chatHistoryReplySchema, chatSendReplySchema } from "@ollu/contracts";
import { matchedPair } from "./match-client.js";

export async function pair(context: TestContext) {
  const guests = await matchedPair(context, "text");
  return guests.map((guest) => {
    const { scope } = guest;
    return {
      ...guest,
      send: async (input: object) => chatSendReplySchema.parse(
        await guest.socket.timeout(3_000).emitWithAck("chat:send", { ...scope, ...input })),
      history: async (after = 0) => chatHistoryReplySchema.parse(
        await guest.socket.timeout(3_000).emitWithAck("chat:history", { ...scope, after })),
    };
  });
}
