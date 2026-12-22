import assert from "node:assert/strict";
import { test, type TestContext } from "node:test";
import { openTab, player, workers } from "./match-client.js";

function move(context: TestContext, url: string, guest: Awaited<ReturnType<typeof player>>, origin: string) {
  return openTab(context, url, guest.cookie.replace(/origin=.+$/, "origin=" + origin), guest.group);
}

test("a country change in another tab interrupts a search even if the original country returns", async (context) => {
  const [first, second] = await workers(context);
  const guest = await player(context, first, "salvador", "US", "video");
  await guest.start();
  const initial = await guest.wait("searching");
  await move(context, second, guest, "CA");
  const restored = await move(context, second, guest, "recife");
  const stopped = await guest.wait("idle", initial.version);
  assert.deepEqual(stopped, { status: "idle", version: initial.version + 1, reason: "origin-changed" });
  assert.deepEqual(await restored.wait("idle"), stopped);
  assert.deepEqual(await guest.start(initial.version), { ok: false, reason: "stale" });
  const restart = await guest.start(stopped.version);
  assert.ok(restart.ok && restart.view.status === "searching");
  assert.deepEqual(restart.view.group, initial.group);
  assert.notEqual(restart.view.searchId, initial.searchId);
});

test("a newly unknown Origin releases a reservation and keeps the other Guest's place", async (context) => {
  const [first, second] = await workers(context);
  const guest = await player(context, first, "salvador", "US", "voice");
  const peer = await player(context, second, "US", "BR", "voice");
  await Promise.all([guest.start(), peer.start()]);
  const [one, two] = await Promise.all([guest.wait("connecting"), peer.wait("connecting")]);
  await guest.command({ action: "acknowledge", attemptId: one.attemptId });
  await move(context, second, guest, "unknown");
  assert.deepEqual(await peer.command({ action: "acknowledge", attemptId: two.attemptId }),
    { ok: false, reason: "stale" });
  const stopped = await guest.wait("idle", one.version);
  const waiting = await peer.wait("searching", two.version);
  assert.equal(waiting.startedAt, two.startedAt);
  assert.equal(waiting.searchId, two.searchId);
  assert.deepEqual(await guest.start(stopped.version), { ok: false, reason: "unknown-origin" });
  assert.ok(!peer.views.some((view) => "partner" in view));

  const restored = await move(context, second, guest, "BR");
  const restart = await restored.start(stopped.version);
  assert.ok(restart.ok && restart.view.status === "searching");
  assert.deepEqual(restart.view.group, one.group);
  const retry = await peer.wait("connecting", waiting.version);
  assert.notEqual(retry.attemptId, two.attemptId);
  assert.equal(retry.startedAt, two.startedAt);
});

test("a city change keeps the queue position and the confirmed location stays fixed until Next", async (context) => {
  const [first, second] = await workers(context);
  const guest = await player(context, first, "salvador", "US");
  const peer = await player(context, second, "US", "BR");
  await guest.start();
  const waiting = await guest.wait("searching");
  await move(context, second, guest, "recife");
  await peer.start();
  const [one, two] = await Promise.all([guest.wait("connecting"), peer.wait("connecting")]);
  assert.equal(one.searchId, waiting.searchId);
  assert.equal(one.startedAt, waiting.startedAt);
  await Promise.all([
    guest.command({ action: "acknowledge", attemptId: one.attemptId }),
    peer.command({ action: "acknowledge", attemptId: two.attemptId }),
  ]);
  const [pair, result] = await Promise.all([guest.wait("matched"), peer.wait("matched")]);
  assert.deepEqual(result.partner, { country: "BR", city: "Recife" });

  await move(context, second, guest, "CA");
  const observer = await openTab(context, first, peer.cookie, peer.group);
  assert.deepEqual(await observer.wait("matched"), { ...result, controls: false });
  const next = await guest.command({ action: "next", pairId: pair.pairId });
  assert.ok(next.ok && next.view.status === "searching");
  assert.deepEqual(next.view.group, waiting.group);
  const newPeer = await player(context, second, "US", "CA");
  await newPeer.start();
  await Promise.all([guest.wait("connecting", pair.version), newPeer.wait("connecting")]);
});

test("a suspended search cannot resume in a different country", async (context) => {
  const [first, second] = await workers(context);
  const guest = await player(context, first, "salvador", "US");
  const observer = await openTab(context, second, guest.cookie, guest.group);
  const start = await guest.start();
  assert.ok(start.ok && start.resumeId);
  guest.socket.disconnect();
  const paused = await observer.wait("suspended");
  const tab = await move(context, second, guest, "CA");
  const stopped = await observer.wait("idle", paused.version);
  assert.equal(stopped.reason, "origin-changed");
  assert.deepEqual(await tab.command({ action: "resume", resumeId: start.resumeId }), { ok: false, reason: "stale" });
  const fresh = await tab.start(stopped.version);
  assert.ok(fresh.ok && fresh.view.status === "searching");
  assert.notEqual(fresh.view.searchId, paused.searchId);
});

test("a departed Guest with an unknown Origin can retry after choosing Search again", async (context) => {
  const [first, second] = await workers(context);
  const guest = await player(context, first, "salvador", "US");
  const peer = await player(context, second, "US", "BR");
  await Promise.all([guest.start(), peer.start()]);
  const [one, two] = await Promise.all([guest.wait("connecting"), peer.wait("connecting")]);
  await Promise.all([
    guest.command({ action: "acknowledge", attemptId: one.attemptId }),
    peer.command({ action: "acknowledge", attemptId: two.attemptId }),
  ]);
  const pair = await peer.wait("matched");
  await move(context, second, guest, "unknown");
  await peer.command({ action: "leave", pairId: pair.pairId });
  const departed = await guest.wait("departed");
  assert.deepEqual(await guest.start(departed.version), { ok: false, reason: "unknown-origin" });
  const home = await guest.wait("idle", departed.version);
  const restored = await move(context, second, guest, "BR");
  const retry = await restored.start(home.version);
  assert.ok(retry.ok && retry.view.status === "searching");
  assert.deepEqual(retry.view.group, guest.group);
});
