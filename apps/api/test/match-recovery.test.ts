import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { once } from "node:events";
import { test } from "node:test";
import { setTimeout as delay } from "node:timers/promises";
import { chatHistoryReplySchema, chatSendReplySchema } from "@ollu/contracts";
import { ConversationsRepository } from "../src/modules/conversations/conversations.repository.js";
import { openTab, player, workers } from "./match-client.js";
import { startApiInstance, startApiWithTargets, startWorker } from "./presence-client.js";

test("only the returning controller can reclaim the original queue position across workers", async (context) => {
  const [first, second] = await workers(context);
  const owner = await player(context, first, "salvador", "US");
  const observer = await openTab(context, second, owner.cookie, owner.group);
  const initial = await owner.start();
  assert.ok(initial.ok && initial.view.status === "searching" && initial.resumeId);
  const visible = await observer.start();
  assert.ok(visible.ok && !visible.resumeId);
  owner.socket.disconnect();
  const paused = await observer.wait("suspended");
  assert.equal(paused.controls, false);
  const visitor = await player(context, second, "US", "BR");
  await visitor.start();
  await visitor.wait("searching");
  const returning = await openTab(context, second, owner.cookie, owner.group);
  const resume = { action: "resume", resumeId: initial.resumeId };
  assert.deepEqual(await observer.command({ ...resume, resumeId: randomUUID() }), { ok: false, reason: "stale" });
  const resumed = await returning.command(resume);
  assert.ok(resumed.ok && resumed.view.status === "searching" && resumed.view.controls && resumed.resumeId);
  assert.notEqual(resumed.resumeId, initial.resumeId);
  assert.deepEqual(await observer.command(resume), { ok: false, reason: "stale" });
  const attempt = await returning.wait("connecting");
  assert.equal(attempt.startedAt, initial.view.startedAt);
  assert.equal(attempt.searchId, initial.view.searchId);
});

test("only a returning controller can cancel a suspended Search without rejoining", async (context) => {
  const [first, second] = await workers(context);
  const owner = await player(context, first, "BR", "US");
  const tab = await openTab(context, second, owner.cookie, owner.group);
  const initial = await owner.start();
  assert.ok(initial.ok && initial.view.status === "searching" && initial.resumeId);
  owner.socket.disconnect();
  const paused = await tab.wait("suspended");
  const cancel = { action: "cancel", searchId: paused.searchId };
  assert.deepEqual(await tab.command(cancel), { ok: false, reason: "not-controller" });
  assert.deepEqual(await tab.command({ ...cancel, resumeId: randomUUID() }), { ok: false, reason: "not-controller" });
  const result = await tab.command({ ...cancel, resumeId: initial.resumeId });
  assert.ok(result.ok && result.view.status === "idle");
  assert.deepEqual(await tab.command({ action: "resume", resumeId: initial.resumeId }), { ok: false, reason: "stale" });
});

test("a stopped worker loses eligibility and releases reservations before late replies", async (context) => {
  const namespace = randomUUID();
  const second = await startApiWithTargets(context, namespace);
  const { url: first, worker } = await startWorker(context, namespace);
  const early = await player(context, first, "BR", "US");
  const waiting = await early.start();
  assert.ok(waiting.ok && waiting.view.status === "searching" && waiting.resumeId);
  const observer = await openTab(context, second, early.cookie, early.group);
  const reserved = await player(context, first, "BR", "US", "voice");
  const partner = await player(context, second, "US", "BR", "voice");
  const initial = await reserved.start();
  assert.ok(initial.ok && initial.resumeId);
  await partner.start();
  const one = await reserved.wait("connecting");
  const two = await partner.wait("connecting");
  await partner.command({ action: "acknowledge", attemptId: two.attemptId });

  const exited = once(worker, "exit");
  assert.ok(worker.kill("SIGKILL"));
  await exited;
  const [paused, restored] = await Promise.all([
    observer.wait("suspended", -1, 4_500), partner.wait("searching", two.version, 4_500),
  ]);
  assert.equal(paused.startedAt, waiting.view.startedAt);
  assert.equal(restored.startedAt, two.startedAt);
  const visitor = await player(context, second, "US", "BR");
  await visitor.start();
  await visitor.wait("searching");
  const tab = await openTab(context, second, early.cookie, early.group);
  await tab.command({ action: "resume", resumeId: waiting.resumeId });
  assert.equal((await tab.wait("connecting")).startedAt, waiting.view.startedAt);

  const returning = await openTab(context, second, reserved.cookie, reserved.group);
  await returning.command({ action: "resume", resumeId: initial.resumeId });
  const again = await returning.wait("connecting");
  assert.equal(again.startedAt, one.startedAt);
  assert.notEqual(again.attemptId, one.attemptId);
  assert.deepEqual(await returning.command({ action: "acknowledge", attemptId: one.attemptId }),
    { ok: false, reason: "stale" });
  assert.equal(partner.views.filter((view) => view.status === "matched").length, 0);
});

async function pair(a: Awaited<ReturnType<typeof player>>, b: Awaited<ReturnType<typeof player>>) {
  const [start] = await Promise.all([a.start(), b.start()]);
  assert.ok(start.ok && start.resumeId);
  const [one, two] = await Promise.all([a.wait("connecting"), b.wait("connecting")]);
  await Promise.all([
    a.command({ action: "acknowledge", attemptId: one.attemptId }),
    b.command({ action: "acknowledge", attemptId: two.attemptId }),
  ]);
  return { resumeId: start.resumeId, owner: await a.wait("matched"), peer: await b.wait("matched") };
}

test("a lost worker briefly pauses a pair and both partners return to the same result", async (context) => {
  const namespace = randomUUID();
  const second = await startApiWithTargets(context, namespace);
  const { url: first, worker } = await startWorker(context, namespace);
  const a = await player(context, first, "salvador", "US");
  const b = await player(context, second, "US", "BR");
  const { resumeId, owner, peer } = await pair(a, b);
  const { pairId, conversationId } = owner;
  assert.ok(conversationId);
  const input = { pairId, conversationId, clientId: randomUUID(), text: "Saved on the first worker" };
  const saved = chatSendReplySchema.parse(await a.socket.timeout(3_000).emitWithAck("chat:send", input));
  assert.ok(saved.ok);
  const exited = once(worker, "exit");
  assert.ok(worker.kill("SIGKILL"));
  await exited;
  const paused = await b.wait("reconnecting", peer.version, 4_500);
  assert.deepEqual(paused, { ...peer, status: "reconnecting", version: paused.version });
  const reply = { pairId: peer.pairId, conversationId, clientId: randomUUID(), text: "Reply after recovery" };
  assert.deepEqual(await b.socket.timeout(3_000).emitWithAck("chat:send", reply), { ok: false, reason: "stale" });
  const tab = await openTab(context, second, a.cookie, a.group);
  const resumed = await tab.command({ action: "resume", resumeId });
  assert.ok(resumed.ok && resumed.view.status === "matched");
  assert.deepEqual(resumed.view, { ...owner, version: resumed.view.version });
  const restored = await b.wait("matched", paused.version);
  assert.deepEqual(restored, { ...peer, version: restored.version });
  const retry = chatSendReplySchema.parse(await tab.socket.timeout(3_000).emitWithAck("chat:send", input));
  assert.ok(retry.ok && retry.message.id === saved.message.id);
  const response = chatSendReplySchema.parse(await b.socket.timeout(3_000).emitWithAck("chat:send", reply));
  assert.ok(response.ok);
  const history = chatHistoryReplySchema.parse(await tab.socket.timeout(3_000).emitWithAck("chat:history", {
    conversationId, pairId, after: 0,
  }));
  assert.ok(history.ok);
  assert.deepEqual(history.messages.map(({ id, from }) => [id, from]), [
    [saved.message.id, "self"], [response.message.id, "partner"],
  ]);
});

test("a frozen tab cannot consume new reservations or displace a takeover", async (context) => {
  const [first, second] = await workers(context);
  const frozen = await player(context, first, "BR", "US");
  frozen.socket.off("match:probe");
  const start = await frozen.start();
  assert.ok(start.ok && start.resumeId && start.view.status === "searching");
  const replacement = await openTab(context, second, frozen.cookie, frozen.group);
  const paused = await replacement.wait("suspended", -1, 4_500);
  assert.ok(frozen.socket.connected);
  const visitor = await player(context, first, "US", "BR");
  await visitor.start();
  await visitor.wait("searching");
  const takeover = await replacement.command({ action: "transfer", version: paused.version });
  assert.ok(takeover.ok && takeover.view.status === "searching");
  assert.equal(takeover.view.startedAt, start.view.startedAt);
  assert.deepEqual(await frozen.command({ action: "resume", resumeId: start.resumeId }),
    { ok: false, reason: "stale" });
  assert.equal((await replacement.wait("connecting")).controls, true);
});

for (const action of ["next", "leave"] as const) {
  test(`${action} during recovery ends the match even if the other Guest reconnects`, async (context) => {
    const [first, second] = await workers(context);
    const a = await player(context, first, "BR", "US");
    const b = await player(context, second, "US", "BR");
    const { resumeId, peer } = await pair(a, b);
    a.socket.disconnect();
    await b.wait("reconnecting");
    const result = await b.command({ action, pairId: peer.pairId });
    assert.ok(result.ok && result.view.status === (action === "next" ? "searching" : "idle"));
    const returning = await openTab(context, second, a.cookie, a.group);
    const recovery = await returning.command({ action: "resume", resumeId });
    assert.ok(recovery.ok && recovery.view.status === "departed");
    assert.deepEqual(await b.command({ action, pairId: peer.pairId }), { ok: false, reason: "stale" });
    assert.equal((await b.wait(action === "next" ? "searching" : "idle", peer.version)).version, result.view.version);
  });
}

test("queue and pair recovery expire independently at 30 and 15 seconds", async (context) => {
  const namespace = randomUUID();
  const first = await startApiWithTargets(context, namespace);
  const app = await startApiInstance(context, namespace);
  const second = await app.getUrl();
  const history = app.get(ConversationsRepository);
  async function queue(inside: boolean) {
    const owner = await player(context, first, "BR", "US");
    const tab = await openTab(context, second, owner.cookie, owner.group);
    const initial = await owner.start();
    assert.ok(initial.ok && initial.resumeId && initial.view.status === "searching");
    const stopped = performance.now();
    owner.socket.disconnect();
    const paused = await tab.wait("suspended");
    const resume = { action: "resume", resumeId: initial.resumeId };
    if (inside) {
      // A later arrival outside the original draw window would win if recovery
      // only restored the displayed timer and joined at the back of the queue.
      await delay(3_000);
      const newcomer = await player(context, second, "BR", "US");
      await newcomer.start();
      await newcomer.wait("searching");
      await delay(29_100 - (performance.now() - stopped));
      const result = await tab.command(resume);
      assert.ok(result.ok && result.view.status === "searching");
      assert.equal(result.view.startedAt, initial.view.startedAt);
      const later = await player(context, second, "US", "BR");
      await later.start();
      assert.equal((await tab.wait("connecting")).startedAt, initial.view.startedAt);
      const unselected = await newcomer.start();
      assert.ok(unselected.ok && unselected.view.status === "searching");
    } else {
      await tab.wait("idle", paused.version, 31_500);
      assert.ok(performance.now() - stopped >= 30_000);
      assert.deepEqual(await tab.command(resume), { ok: false, reason: "stale" });
    }
  }

  async function confirmed(inside: boolean) {
    const mode = inside ? "video" : "voice";
    const a = await player(context, first, "BR", "US", mode);
    const b = await player(context, second, "US", "BR", mode);
    const { resumeId, peer } = await pair(a, b);
    const stopped = performance.now();
    a.socket.disconnect();
    const paused = await b.wait("reconnecting");
    const tab = await openTab(context, second, a.cookie, a.group);
    if (inside) {
      await delay(14_100);
      const result = await tab.command({ action: "resume", resumeId });
      assert.ok(result.ok && result.view.status === "matched");
      assert.equal((await b.wait("matched", paused.version)).pairId, peer.pairId);
      assert.equal(result.view.conversationId, peer.conversationId);
    } else {
      const gone = await b.wait("departed", paused.version, 16_500);
      assert.ok(performance.now() - stopped >= 15_000);
      assert.deepEqual(await tab.command({ action: "resume", resumeId }), { ok: false, reason: "stale" });
      assert.deepEqual(await b.start(), { ok: true, view: gone });
      const id = peer.conversationId;
      assert.ok(id);
      await context.waitFor(async () => assert.equal((await history.findById(id))?.endReason, "expired"));
    }
  }

  await Promise.all([queue(true), queue(false), confirmed(true), confirmed(false)]);
});

test("a responsive pair can still confirm just before the five-second cutoff", async (context) => {
  const [first, second] = await workers(context);
  const a = await player(context, first, "BR", "US");
  const b = await player(context, second, "US", "BR");
  await Promise.all([a.start(), b.start()]);
  const [one, two] = await Promise.all([a.wait("connecting"), b.wait("connecting")]);
  assert.ok((await a.command({ action: "acknowledge", attemptId: one.attemptId })).ok);
  await delay(4_400);
  const result = await b.command({ action: "acknowledge", attemptId: two.attemptId });
  assert.ok(result.ok && result.view.status === "matched");
  await a.wait("matched");
});
