import assert from "node:assert/strict";
import { randomUUID, randomUUIDv7 } from "node:crypto";
import { test, type TestContext } from "node:test";
import { chatHistoryReplySchema, chatSendReplySchema } from "@ollu/contracts";
import { openTab, player, workers } from "./match-client.js";
import { nextEvent } from "./presence-client.js";

async function pair(context: TestContext) {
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
      ...guest, scope, url: second,
      send: async (input: object) => chatSendReplySchema.parse(
        await guest.socket.timeout(3_000).emitWithAck("chat:send", { ...scope, ...input })),
      history: async (after = 0) => chatHistoryReplySchema.parse(
        await guest.socket.timeout(3_000).emitWithAck("chat:history", { ...scope, after })),
    };
  }));
}

test("the peer on another worker can read a saved message in the correct Conversation", async (context) => {
  const [owner, peer] = await pair(context);
  assert.ok(owner && peer);
  const { conversationId } = owner.scope;
  const clientId = randomUUID();
  const text = "Olá 👋\nHow are you?";
  const before = Date.now();
  const [changed, reply] = await Promise.all([nextEvent(peer.socket, "chat:changed"), owner.send({ clientId, text })]);
  assert.ok(reply.ok);
  const { id, createdAt } = reply.message;
  assert.ok(Date.parse(createdAt) >= before && Date.parse(createdAt) <= Date.now());
  const message = { id, createdAt, conversationId, text, sequence: 1 };
  assert.deepEqual(reply.message, { ...message, clientId, from: "self" });
  assert.deepEqual(changed, { conversationId });
  assert.deepEqual(await peer.history(), { ok: true, messages: [{ ...message, from: "partner" }], more: false });
});

test("concurrent retries save once while each Guest can independently send in the same order", async (context) => {
  const [owner, peer] = await pair(context);
  assert.ok(owner && peer);
  const input = { clientId: randomUUID(), text: "First Guest" };
  const [saved, retry, other] = await Promise.all([
    owner.send(input), owner.send(input), peer.send({ ...input, text: "Second Guest" }),
  ]);
  assert.ok(saved.ok && other.ok);
  assert.deepEqual(retry, saved);
  assert.deepEqual(await owner.send({ ...input, text: "Different payload" }), { ok: false, reason: "invalid" });
  const history = await owner.history();
  const remote = await peer.history();
  assert.ok(history.ok && remote.ok);
  assert.deepEqual(history.messages.map(({ sequence }) => sequence), [1, 2]);
  assert.deepEqual(history.messages.map(({ id }) => id), remote.messages.map(({ id }) => id));
  assert.deepEqual(await peer.history(1), { ok: true, messages: remote.messages.slice(1), more: false });
});

test("only valid text up to 2,000 Unicode characters reaches the Conversation", async (context) => {
  const [owner, peer] = await pair(context);
  assert.ok(owner && peer);
  const text = "🌿".repeat(2_000);
  const clientId = randomUUID();
  const invalid = { ok: false, reason: "invalid" };
  for (const input of [
    { text: "  \n\t" }, { text: "" }, { text: text + "a" }, { text: "ok", senderId: randomUUID() },
    { text: "ok", sequence: 8 }, { text: null }, { text: "broken\0" }, { text: "\ud800" },
  ]) {
    assert.deepEqual(await owner.send({ clientId, ...input }), invalid);
  }
  assert.deepEqual(await owner.history(-1), invalid);
  const saved = await owner.send({ text, clientId });
  assert.ok(saved.ok && saved.message.sequence === 1);
  const history = await peer.history();
  assert.ok(history.ok && history.messages.length === 1);
  assert.equal(history.messages[0]?.text, text);
});

test("an observer, former controller and stale Conversation cannot send or read private messages", async (context) => {
  const [owner, peer] = await pair(context);
  assert.ok(owner && peer);
  const stale = { ok: false, reason: "stale" };
  const input = { clientId: randomUUID(), text: "Only for this partner" };
  assert.deepEqual(await owner.send({ ...input, conversationId: randomUUIDv7() }), stale);
  const observer = await openTab(context, owner.url, owner.cookie, owner.group);
  const watching = await observer.wait("matched");
  const socket = observer.socket;
  assert.deepEqual(await socket.timeout(3_000).emitWithAck("chat:send", { ...owner.scope, ...input }), stale);
  assert.deepEqual(await socket.timeout(3_000).emitWithAck("chat:history", { ...owner.scope, after: 0 }), stale);
  const moved = await observer.command({ action: "transfer", version: watching.version });
  assert.ok(moved.ok && moved.view.status === "matched");
  assert.deepEqual(await owner.send(input), stale);
  assert.deepEqual(await owner.send({ ...input, pairId: moved.view.pairId }), stale);
  assert.deepEqual(await owner.history(), stale);
  assert.deepEqual(await peer.history(), { ok: true, messages: [], more: false });
  await peer.command({ action: "leave", pairId: peer.scope.pairId });
  assert.deepEqual(await peer.send(input), stale);
  assert.deepEqual(await peer.history(), stale);
});
