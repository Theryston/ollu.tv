import assert from "node:assert/strict";
import { randomUUIDv7 } from "node:crypto";
import { test, type TestContext } from "node:test";
import { setTimeout as delay } from "node:timers/promises";
import { callReplySchema, type Mode } from "@ollu/contracts";
import { RoomServiceClient } from "livekit-server-sdk";
import { AppConfig } from "../src/config/config.module.js";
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

test("only controlling tabs on separate workers can enter a shared Voice call", async (context) => {
  const [owner, peer] = await pair(context, "voice");
  assert.ok(owner && peer);
  const observer = await openTab(context, owner.url, owner.cookie, owner.group);
  const watching = await observer.wait("matched");
  const stale = { ok: false, reason: "stale" };
  assert.deepEqual(await owner.sync({}, observer.socket), stale);
  assert.deepEqual(await owner.sync({ retryAttemptId: randomUUIDv7() }, observer.socket), stale);
  assert.deepEqual(await owner.sync({ retryAttemptId: randomUUIDv7() }), stale);
  assert.deepEqual(await owner.sync({ conversationId: randomUUIDv7() }), stale);
  assert.deepEqual(await owner.sync({ mode: "voice" }), { ok: false, reason: "invalid" });
  const [first, second] = await Promise.all([owner.sync(), peer.sync()]);
  assert.ok(first.ok && second.ok);
  assert.equal(first.attemptId, second.attemptId);
  assert.equal(first.publish, false);
  assert.equal(first.elapsedMs, 0);
  assert.deepEqual(await owner.sync({
    retryAttemptId: first.attemptId, participant: { attemptId: first.attemptId, connected: true, prepared: true },
  }), { ok: false, reason: "invalid" });
  assert.deepEqual(await owner.sync({
    participant: { attemptId: first.attemptId, connected: true, prepared: true, camera: "TR_camera" },
  }), { ok: false, reason: "invalid" });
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
  if (process.env.TEST_LIVEKIT) {
    const { url, key, secret } = new AppConfig(process.env).livekit;
    const rooms = new RoomServiceClient(url, key, secret);
    const deadline = Date.now() + 5_000;
    let resumed = await peer.sync();
    while ((!resumed.ok || !resumed.connection) && Date.now() < deadline) {
      await delay(100);
      resumed = await peer.sync();
    }
    assert.ok(resumed.ok && resumed.connection);
    assert.notEqual(resumed.attemptId, first.attemptId);
    // The old token is scoped to a room that no longer exists. LiveKit
    // room auto-creation is disabled, so it cannot grant re-entry.
    const active = await rooms.listRooms([first.attemptId, resumed.attemptId]);
    assert.deepEqual(active.map(room => room.name), [resumed.attemptId]);
  }
  await peer.command({ action: "leave", pairId: peer.scope.pairId });
  assert.deepEqual(await peer.sync(), stale);
  assert.deepEqual(await peer.sync({ retryAttemptId: first.attemptId }), stale);
});

test("Video controllers share a receive-only attempt and cannot release an unverified camera", async (context) => {
  const [owner, peer] = await pair(context, "video");
  assert.ok(owner && peer);
  const [first, second] = await Promise.all([owner.sync(), peer.sync()]);
  assert.ok(first.ok && second.ok);
  assert.equal(first.attemptId, second.attemptId);
  assert.equal(first.publish, false);
  const participant = { attemptId: first.attemptId, connected: true, prepared: true };
  const update = await owner.sync({ participant: { ...participant, camera: "TR_camera" } });
  assert.ok(update.ok);
  assert.deepEqual(update.released, []);
  assert.deepEqual(await owner.sync({ participant: { ...participant, camera: "invalid" } }),
    { ok: false, reason: "invalid" });
  await peer.command({ action: "leave", pairId: peer.scope.pairId });
  assert.deepEqual(await owner.sync(), { ok: false, reason: "stale" });
});

test("Text cannot enter a call", async (context) => {
  const [guest] = await pair(context, "text");
  assert.deepEqual(await guest!.sync(), { ok: false, reason: "stale" });
});

test("handing control straight back invalidates the original room even when the unchanged Guest claimed it", async (context) => {
  const [owner, peer] = await pair(context, "voice");
  assert.ok(owner && peer);
  const observer = await openTab(context, owner.url, owner.cookie, owner.group);
  const watching = await observer.wait("matched");
  const original = await peer.sync();
  assert.ok(original.ok);
  const transfer = await observer.command({ action: "transfer", version: watching.version });
  assert.ok(transfer.ok && transfer.view.status === "matched");
  const returned = await owner.command({ action: "transfer", version: transfer.view.version });
  assert.ok(returned.ok && returned.view.status === "matched");
  assert.equal(returned.view.conversationId, owner.scope.conversationId);
  assert.notEqual(returned.view.pairId, owner.scope.pairId);
  const stale = { ok: false, reason: "stale" };
  assert.deepEqual(await owner.sync(), stale);
  assert.deepEqual(await owner.sync({ pairId: transfer.view.pairId }, observer.socket), stale);

  const participant = { attemptId: original.attemptId, connected: true, prepared: true };
  const current = { pairId: returned.view.pairId };
  assert.deepEqual(await owner.sync({ ...current, participant }), { ok: false, reason: "unavailable" });
  assert.deepEqual(await peer.sync({ participant }), { ok: false, reason: "unavailable" });
  const deadline = Date.now() + 5_000;
  let next = await owner.sync(current);
  while (!next.ok && next.reason === "unavailable" && Date.now() < deadline) {
    await delay(100);
    next = await owner.sync(current);
  }
  assert.ok(next.ok);
  assert.notEqual(next.attemptId, original.attemptId);
  const partner = await peer.sync();
  assert.ok(partner.ok);
  assert.equal(partner.attemptId, next.attemptId);
  await peer.command({ action: "leave", pairId: peer.scope.pairId });
});
