import assert from "node:assert/strict";
import { test } from "node:test";
import { player, workers } from "./match-client.js";

type Guest = Awaited<ReturnType<typeof player>>;

async function confirm(guest: Guest, after = -1) {
  const attempt = await guest.wait("connecting", after);
  const reply = await guest.command({ action: "acknowledge", attemptId: attempt.attemptId });
  assert.ok(reply.ok);
  return guest.wait("matched", attempt.version);
}

test("Next starts a fresh search only for the initiator and invalidates the previous pair", async (context) => {
  const [first, second] = await workers(context);
  const a = await player(context, first, "BR", "US", "voice");
  const b = await player(context, second, "US", "BR", "voice");
  const original = await a.start();
  assert.ok(original.ok && original.view.status === "searching");
  await b.start();
  const [one, two] = await Promise.all([confirm(a), confirm(b)]);
  const next = { action: "next", pairId: one.pairId };
  const result = await a.command(next);
  assert.ok(result.ok && result.view.status === "searching");
  assert.deepEqual(result.view.group, a.group);
  assert.notEqual(result.view.searchId, original.view.searchId);
  assert.ok(result.view.startedAt > original.view.startedAt);
  const departed = await b.wait("departed");
  assert.equal(departed.pairId, two.pairId);
  assert.deepEqual(await b.start(), { ok: true, view: departed });
  const stale = { ok: false, reason: "stale" };
  assert.deepEqual(await a.command(next), stale);
  assert.deepEqual(await a.command({ ...next, action: "leave" }), stale);
  assert.deepEqual(await b.command({ ...next, pairId: two.pairId }), stale);
  assert.deepEqual(await a.start(), result);
});
