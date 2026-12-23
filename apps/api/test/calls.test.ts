import assert from "node:assert/strict";
import { randomUUIDv7 } from "node:crypto";
import { test, type TestContext } from "node:test";
import { setTimeout as delay } from "node:timers/promises";
import { callReplySchema, type Mode } from "@ollu/contracts";
import { openTab, player, workers } from "./match-client.js";

async function pair(context: TestContext, mode: Mode) {
  const [first, second] = await workers(context);
  const owner = await player(context, first, "BR", "US", mode);
  const peer = await player(context, second, "US", "BR", mode);
  await Promise.all([owner.start(), peer.start()]);
  for (const guest of [owner, peer]) {
    const { attemptId } = await guest.wait("connecting");
    await guest.command({ action: "acknowledge", attemptId });
  }
  return Promise.all([owner, peer].map(async (guest) => {
    const { conversationId, pairId } = await guest.wait("matched");
    assert.ok(conversationId);
    const scope = { conversationId, pairId };
    const sync = async (extra = {}, socket = guest.socket) =>
      callReplySchema.parse(await socket.timeout(3_000).emitWithAck("call:sync", { ...scope, ...extra }));
    return { ...guest, scope, sync, url: second };
  }));
}

test("only Voice controllers on separate workers can enter a shared receive-only call", async (context) => {
  const [owner, peer] = await pair(context, "voice");
  assert.ok(owner && peer);
  const observer = await openTab(context, owner.url, owner.cookie, owner.group);
  const watching = await observer.wait("matched");
  const stale = { ok: false, reason: "stale" };
  assert.deepEqual(await owner.sync({}, observer.socket), stale);
  assert.deepEqual(await owner.sync({ conversationId: randomUUIDv7() }), stale);
  assert.deepEqual(await owner.sync({ mode: "voice" }), { ok: false, reason: "invalid" });
  const [first, second] = await Promise.all([owner.sync(), peer.sync()]);
  assert.ok(first.ok && second.ok);
  assert.equal(first.attemptId, second.attemptId);
  assert.equal(first.publish, false);
  assert.equal(first.elapsedMs, 0);
  // A local media server is optional for the narrow API suite.
  if (process.env.TEST_LIVEKIT) {
    const deadline = Date.now() + 5_000;
    let result = await owner.sync();
    while (result.ok && !result.connection && Date.now() < deadline) {
      await delay(100);
      result = await owner.sync();
    }
    assert.ok(result.ok && result.connection);
    const claims = JSON.parse(Buffer.from(result.connection.token.split(".")[1]!, "base64url").toString());
    assert.equal(claims.video.room, first.attemptId);
    assert.equal(claims.video.canPublish, false);
    assert.equal(claims.video.canPublishData, false);
    assert.ok(claims.exp <= Date.now() / 1000 + 31);
  }
  await observer.command({ action: "transfer", version: watching.version });
  assert.deepEqual(await owner.sync(), stale);
  await peer.command({ action: "leave", pairId: peer.scope.pairId });
  assert.deepEqual(await peer.sync(), stale);
});

test("Text cannot enter a call", async (context) => {
  const [guest] = await pair(context, "text");
  assert.deepEqual(await guest!.sync(), { ok: false, reason: "stale" });
});
