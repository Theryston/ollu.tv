import assert from "node:assert/strict";
import { test } from "node:test";
import { setTimeout as delay } from "node:timers/promises";
import { openTab, player, workers } from "./match-client.js";

const stale = { ok: false, reason: "stale" };

test("taking control on another worker preserves the original place ahead of a later arrival", async (context) => {
  const [first, second] = await workers(context);
  const owner = await player(context, first, "salvador", "US", "voice");
  await owner.start();
  const original = await owner.wait("searching");
  const tab = await openTab(context, second, owner.cookie, { countryRoom: "BR", mode: "text" });
  assert.deepEqual(await tab.wait("searching"), { ...original, controls: false });
  await delay(2_050);
  const later = await player(context, first, "BR", "US", "voice");
  await later.start();
  const transfer = { action: "transfer", version: original.version };
  const result = await tab.command(transfer);
  assert.ok(result.ok && result.view.status === "searching");
  assert.equal(result.view.controls, true);
  assert.equal(result.view.startedAt, original.startedAt);
  assert.deepEqual(result.view.group, original.group);
  assert.deepEqual(await owner.wait("searching", original.version), { ...result.view, controls: false });
  assert.deepEqual(await owner.command(transfer), stale);
  assert.deepEqual(await owner.command({ action: "cancel", searchId: result.view.searchId }),
    { ok: false, reason: "not-controller" });
  owner.socket.disconnect();
  const partner = await player(context, first, "US", "BR", "voice");
  await partner.start();
  assert.equal((await tab.wait("connecting")).startedAt, original.startedAt);
  await partner.wait("connecting");
  const unselected = await later.start();
  assert.ok(unselected.ok && unselected.view.status === "searching");
});

test("one competing transfer wins and returning control never revives an old Cancel or Leave", async (context) => {
  const [first, second] = await workers(context);
  const owner = await player(context, first, "BR", "US");
  await owner.start();
  const original = await owner.wait("searching");
  const left = await openTab(context, second, owner.cookie, owner.group);
  const right = await openTab(context, first, owner.cookie, owner.group);
  const take = { action: "transfer", version: original.version };
  const outcomes = await Promise.all([left.command(take), right.command(take)]);
  assert.equal(outcomes.filter((reply) => reply.ok).length, 1);
  assert.deepEqual(outcomes.find((reply) => !reply.ok), stale);
  const passive = await owner.wait("searching", original.version);
  const regained = await owner.command({ action: "transfer", version: passive.version });
  assert.ok(regained.ok && regained.view.status === "searching" && regained.view.controls);
  assert.deepEqual(await owner.command({ action: "cancel", searchId: original.searchId }), stale);

  const partner = await player(context, second, "US", "BR");
  await partner.start();
  for (const guest of [owner, partner]) {
    const { attemptId } = await guest.wait("connecting");
    await guest.command({ action: "acknowledge", attemptId });
  }
  const match = await owner.wait("matched");
  const other = await partner.wait("matched");
  const transfer = { action: "transfer", version: match.version };
  const moved = await left.command(transfer);
  assert.ok(moved.ok && moved.view.status === "matched" && moved.view.controls);
  assert.deepEqual(moved.view.partner, match.partner);
  assert.deepEqual(moved.view.group, match.group);
  assert.deepEqual(await owner.wait("matched", match.version), { ...moved.view, controls: false });
  assert.deepEqual(await owner.command({ action: "next", pairId: moved.view.pairId }),
    { ok: false, reason: "not-controller" });
  const returned = await owner.command({ ...transfer, version: moved.view.version });
  assert.ok(returned.ok && returned.view.status === "matched" && returned.view.controls);
  assert.deepEqual(await owner.command({ action: "leave", pairId: match.pairId }), stale);
  assert.deepEqual(await partner.start(), { ok: true, view: other });
  const end = await owner.command({ action: "leave", pairId: returned.view.pairId });
  assert.ok(end.ok && end.view.status === "idle");
  assert.deepEqual(await right.command({ ...transfer, version: returned.view.version }), stale);
  await partner.wait("departed");
});

test("a reservation needs a fresh acknowledgment from the new controller", async (context) => {
  const [first, second] = await workers(context);
  const owner = await player(context, first, "BR", "US");
  const observer = await openTab(context, second, owner.cookie, owner.group);
  const partner = await player(context, second, "US", "BR");
  await Promise.all([owner.start(), partner.start()]);
  const original = await owner.wait("connecting");
  const other = await partner.wait("connecting");
  const oldReply = { action: "acknowledge", attemptId: original.attemptId };
  assert.deepEqual(await observer.command(oldReply), { ok: false, reason: "not-controller" });
  assert.deepEqual(await owner.command(oldReply), { ok: true, view: original });
  const transfer = await observer.command({ action: "transfer", version: original.version });
  assert.ok(transfer.ok && transfer.view.status === "connecting" && transfer.view.controls);
  assert.deepEqual(await partner.command({ action: "acknowledge", attemptId: other.attemptId }),
    { ok: true, view: other });
  assert.deepEqual(await owner.command(oldReply), stale);
  assert.deepEqual(await observer.command(oldReply), stale);
  const freshReply = { action: "acknowledge", attemptId: transfer.view.attemptId };
  assert.deepEqual(await owner.command(freshReply), { ok: false, reason: "not-controller" });
  const confirmed = await observer.command(freshReply);
  assert.ok(confirmed.ok && confirmed.view.status === "matched" && confirmed.view.controls);
  await partner.wait("matched");
});
