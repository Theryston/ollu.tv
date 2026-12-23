import assert from "node:assert/strict";
import type { TestContext } from "node:test";
import { chatHistoryReplySchema, chatSendReplySchema } from "@ollu/contracts";
import { player, workers } from "./match-client.js";

export async function pair(context: TestContext) {
  const [first, second] = await workers(context);
  const owner = await player(context, first, "BR", "US");
  const peer = await player(context, second, "US", "BR");
  await Promise.all([owner.start(), peer.start()]);
  for (const guest of [owner, peer]) {
    const { attemptId } = await guest.wait("connecting");
    await guest.command({ action: "acknowledge", attemptId });
  }
  return Promise.all([owner, peer].map(async (guest) => {
    const { conversationId, pairId } = await guest.wait("matched");
    assert.ok(conversationId);
    const scope = { conversationId, pairId };
    return {
      ...guest, scope, url: second, alternateUrl: first,
      send: async (input: object) => chatSendReplySchema.parse(
        await guest.socket.timeout(3_000).emitWithAck("chat:send", { ...scope, ...input })),
      history: async (after = 0) => chatHistoryReplySchema.parse(
        await guest.socket.timeout(3_000).emitWithAck("chat:history", { ...scope, after })),
    };
  }));
}
