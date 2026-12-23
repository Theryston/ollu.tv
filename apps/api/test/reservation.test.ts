import assert from "node:assert/strict";
import { test } from "node:test";
import { player, workers } from "./match-client.js";
import { connect } from "./presence-client.js";

test("a reciprocal arrival reserves both Guests across workers without disclosing locations", async (context) => {
  const [first, second] = await workers(context);
  const brazil = await player(context, first, "salvador", "US", "video");
  const us = await player(context, second, "US", "BR", "video");
  const waiting = await brazil.start();
  assert.ok(waiting.ok && waiting.view.status === "searching");
  assert.ok((await us.start()).ok);
  const [one, two] = await Promise.all([brazil.wait("connecting"), us.wait("connecting")]);
  assert.notEqual(one.attemptId, two.attemptId);
  assert.deepEqual(one, {
    ...waiting.view, status: "connecting", version: waiting.view.version + 1, attemptId: one.attemptId,
  });
  assert.deepEqual(Object.keys(two).sort(), Object.keys(one).sort());
});

test("only two current acknowledgments reveal the approximate result, once", async (context) => {
  const [first, second] = await workers(context);
  const brazil = await player(context, first, "salvador", "US", "voice");
  const us = await player(context, second, "US", "BR", "voice");
  await Promise.all([brazil.start(), us.start()]);
  const [one, two] = await Promise.all([brazil.wait("connecting"), us.wait("connecting")]);
  const ack = { action: "acknowledge", attemptId: one.attemptId };
  assert.deepEqual(await brazil.command(ack), { ok: true, view: one });
  assert.deepEqual(await brazil.command(ack), { ok: true, view: one });
  assert.deepEqual(await us.command(ack), { ok: false, reason: "stale" });

  const confirm = { ...ack, attemptId: two.attemptId };
  const response = await us.command(confirm);
  const [a, b] = await Promise.all([brazil.wait("matched"), us.wait("matched")]);
  assert.deepEqual(response, { ok: true, view: b });
  assert.notEqual(a.pairId, b.pairId);
  assert.ok(a.conversationId);
  assert.equal(a.conversationId, b.conversationId);
  assert.notEqual(a.conversationId, a.pairId);
  assert.notEqual(a.conversationId, b.pairId);
  assert.deepEqual(a.partner, { country: "US" });
  assert.deepEqual(b.partner, { country: "BR", city: "Salvador" });
  assert.deepEqual(Object.keys(a).sort(), ["controls", "conversationId", "group", "pairId", "partner", "status", "version"]);
  assert.deepEqual(await us.command(confirm), { ok: false, reason: "stale" });
  assert.deepEqual(await brazil.start(), { ok: true, view: a });
});

test("a missed five-second deadline restores only the responsive search, including its place", async (context) => {
  const [first, second] = await workers(context);
  const waiting = await player(context, first, "BR", "BR");
  const frozen = await player(context, second, "recife", "BR");
  const initial = await waiting.start();
  assert.ok(initial.ok && initial.view.status === "searching");
  const start = Date.now();
  await frozen.start();
  const [one, two] = await Promise.all([waiting.wait("connecting"), frozen.wait("connecting")]);
  assert.ok((await waiting.command({ action: "acknowledge", attemptId: one.attemptId })).ok);
  const restored = await waiting.wait("searching", one.version, 6_500);
  assert.ok(Date.now() - start >= 5_000);
  assert.deepEqual(restored, { ...initial.view, version: restored.version });
  assert.deepEqual(await frozen.command({ action: "acknowledge", attemptId: two.attemptId }), {
    ok: false, reason: "stale",
  });
  const available = await player(context, second, "BR", "BR");
  await available.start();
  const again = await waiting.wait("connecting", restored.version);
  assert.notEqual(again.attemptId, one.attemptId);
});

test("only one contender can reserve a Guest and cancellation hands off the original search", async (context) => {
  const [first, second] = await workers(context);
  const guest = await player(context, first, "BR", "US");
  const a = await player(context, second, "US", "BR");
  const b = await player(context, first, "US", "BR");
  await guest.start();
  await Promise.all([a.start(), b.start()]);
  const reserved = await guest.wait("connecting");
  const candidates = await Promise.all([a.start(), b.start()]);
  const [winner, waiting] = candidates[0]?.ok && candidates[0].view.status === "connecting" ? [a, b] : [b, a];
  assert.equal(candidates.filter((reply) => reply.ok && reply.view.status === "searching").length, 1);
  const current = await winner.wait("connecting");
  const cancel = { action: "cancel", searchId: current.searchId };
  const canceled = await winner.command(cancel);
  assert.ok(canceled.ok && canceled.view.status === "idle");
  assert.deepEqual(await winner.command(cancel), { ok: false, reason: "stale" });
  const replacement = await guest.wait("connecting", reserved.version, 1_500);
  assert.equal(replacement.startedAt, reserved.startedAt);
  assert.equal(replacement.searchId, reserved.searchId);
  assert.notEqual(replacement.attemptId, reserved.attemptId);
  assert.deepEqual(await guest.command({ action: "acknowledge", attemptId: reserved.attemptId }), {
    ok: false, reason: "stale",
  });
  await waiting.wait("connecting");
});

test("Leave goes home once and lets the other person choose to search again", async (context) => {
  const [first, second] = await workers(context);
  const a = await player(context, first, "BR", "BR");
  const b = await player(context, second, "BR", "BR");
  await Promise.all([a.start(), b.start()]);
  const [one, two] = await Promise.all([a.wait("connecting"), b.wait("connecting")]);
  await Promise.all([
    a.command({ action: "acknowledge", attemptId: one.attemptId }),
    b.command({ action: "acknowledge", attemptId: two.attemptId }),
  ]);
  const [aPair, bPair] = await Promise.all([a.wait("matched"), b.wait("matched")]);
  assert.deepEqual(await a.command({ action: "cancel", searchId: one.searchId }), { ok: false, reason: "stale" });
  const leave = { action: "leave", pairId: aPair.pairId };
  const result = await a.command(leave);
  assert.ok(result.ok && result.view.status === "idle");
  assert.deepEqual(await a.command(leave), { ok: false, reason: "stale" });
  const departed = await b.wait("departed");
  assert.deepEqual(departed, {
    status: "departed", controls: true, group: b.group, version: bPair.version + 1, pairId: bPair.pairId,
  });
  assert.deepEqual(await b.start(), { ok: true, view: departed });
  const restart = await b.start(departed.version);
  assert.ok(restart.ok && restart.view.status === "searching");
  assert.notEqual(restart.view.searchId, two.searchId);
});

test("ineligible earlier waiters cannot block the reciprocal pair", async (context) => {
  const [first, second] = await workers(context);
  const movedGuests = await Promise.all(["BR", "recife", "rio"].map(async (origin) => {
    const stale = await player(context, first, origin, "US");
    await stale.start();
    await stale.wait("searching");
    const moved = await connect(context, second, stale.cookie.replace(/origin=.+$/, "origin=CA"));
    await moved.timeout(3_000).emitWithAck("presence:resume", stale.group);
    return stale;
  }));

  const brazil = await player(context, first, "BR", "US");
  const us = await player(context, second, "US", "BR");
  await brazil.start();
  await brazil.wait("searching");
  await us.start();
  await Promise.all([brazil.wait("connecting"), us.wait("connecting")]);
  for (const guest of movedGuests) assert.ok(!guest.views.some((view) => view.status === "connecting"));
});

test("one-sided choices, identical outbound searches and different Modes stay separate", async (context) => {
  const [first, second] = await workers(context);
  const visitors = await Promise.all([
    player(context, first, "BR", "US"),
    player(context, second, "rio", "US"),
    player(context, second, "US", "US"),
    player(context, first, "US", "BR", "video"),
  ]);
  await Promise.all(visitors.map((guest) => guest.start()));
  await Promise.all(visitors.map((guest) => guest.wait("searching")));
  const partner = await player(context, second, "BR", "US", "video");
  await partner.start();
  await visitors[3]!.wait("connecting");
  for (const guest of visitors.slice(0, 3)) {
    const reply = await guest.start();
    assert.ok(reply.ok && reply.view.status === "searching");
  }
});

test("simultaneous cancellation and final acknowledgment converge on one outcome", async (context) => {
  const [first, second] = await workers(context);
  const a = await player(context, first, "BR", "BR");
  const b = await player(context, second, "BR", "BR");
  await Promise.all([a.start(), b.start()]);
  const [one, two] = await Promise.all([a.wait("connecting"), b.wait("connecting")]);
  await a.command({ action: "acknowledge", attemptId: one.attemptId });
  const [accept, cancel] = await Promise.all([
    b.command({ action: "acknowledge", attemptId: two.attemptId }),
    a.command({ action: "cancel", searchId: one.searchId }),
  ]);
  assert.notEqual(accept.ok, cancel.ok);
  if (accept.ok) {
    assert.equal(accept.view.status, "matched");
    await a.wait("matched");
  } else {
    assert.ok(cancel.ok && cancel.view.status === "idle");
    await b.wait("searching", two.version);
  }
  assert.deepEqual(await b.command({ action: "acknowledge", attemptId: two.attemptId }), {
    ok: false, reason: "stale",
  });
});

test("disconnecting during a reservation releases the other Guest before the deadline", async (context) => {
  const [first, second] = await workers(context);
  const a = await player(context, first, "BR", "US");
  const b = await player(context, second, "US", "BR");
  await Promise.all([a.start(), b.start()]);
  const one = await a.wait("connecting");
  b.socket.disconnect();
  const restored = await a.wait("searching", one.version);
  assert.equal(restored.searchId, one.searchId);
  assert.equal(restored.startedAt, one.startedAt);
});
