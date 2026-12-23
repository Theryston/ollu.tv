import { readCallReply } from "../src/features/conversation/call-reply.ts";
import assert from "node:assert/strict";
import { randomUUIDv7 } from "node:crypto";
import { test } from "node:test";
import { getQueryClient } from "../src/lib/query-client.ts";
import { chatHistory, historyCursor } from "../src/features/conversation/chat-history.ts";

const conversationId = randomUUIDv7();
const scope = { conversationId, pairId: randomUUIDv7() };
const message = {
  id: randomUUIDv7(), from: "partner" as const, sequence: 1, receipt: "saved" as const,
  conversationId, text: "One", createdAt: new Date().toISOString(),
  attachment: { type: "image/png" as const, bytes: 123, viewOnce: true as const },
};

function request(reply: Promise<unknown>) {
  const cache = getQueryClient();
  const socket = { id: "tab", connected: true, timeout: () => ({ emitWithAck: () => reply }) };
  const options = chatHistory(cache, historyCursor(), { current: socket }, scope);
  const read = () => cache.query({ ...options, retry: false });
  return { cache, socket, read, queryKey: options.queryKey };
}

test("a stale history refresh cannot undo a receipt or a displayed attachment", async () => {
  const delayed = Promise.withResolvers<unknown>();
  const { cache, queryKey, read } = request(delayed.promise);
  cache.setQueryData(queryKey, [message]);
  const result = read();
  const known = { ...message, receipt: "read" as const, attachment: { ...message.attachment, opened: true as const } };
  cache.setQueryData(queryKey, [known]);
  delayed.resolve({ ok: true, messages: [message], more: false });
  assert.deepEqual(await result, [known]);
  assert.deepEqual(cache.getQueryData(queryKey), [known]);
});

for (const [scenario, reply] of [
  ["malformed replies", { ok: true, messages: [{}], more: false }],
  ["out of order messages", { ok: true, messages: [{ ...message, sequence: 2 }, message], more: false }],
  ["inconsistent pagination", { ok: true, messages: [], more: true }],
  ["another Conversation", { ok: true, messages: [{ ...message, conversationId: randomUUIDv7() }], more: false }],
] as const) {
  test(`history rejects ${scenario} without overwriting known messages`, async () => {
    const { cache, queryKey, read } = request(Promise.resolve(reply));
    cache.setQueryData(queryKey, [message]);
    await assert.rejects(read());
    assert.deepEqual(cache.getQueryData(queryKey), [message]);
  });
}

test("a controller switch cancels the old tab's history response", async () => {
  const delayed = Promise.withResolvers<unknown>();
  const { socket, read, cache, queryKey } = request(delayed.promise);
  const pending = read();
  socket.id = "new-tab";
  delayed.resolve({ ok: true, messages: [message], more: false });
  await assert.rejects(pending);
  assert.deepEqual(cache.getQueryData(queryKey), []);
});

test("a malformed or superseded call response never releases media", () => {
  const attempt = randomUUIDv7();
  const ready = {
    ok: true, attemptId: attempt, phase: "recording", elapsedMs: 1500,
    publish: true, validForMs: 750, released: ["TR_audio"],
  };
  assert.deepEqual(readCallReply(ready, "tab", "tab", attempt), ready);
  assert.throws(() => readCallReply({ ...ready, validForMs: "750" }, "tab", "tab", attempt));
  assert.throws(() => readCallReply(ready, "tab", "new-tab", attempt));
  assert.throws(() => readCallReply(ready, "tab", "tab", randomUUIDv7()));
});
