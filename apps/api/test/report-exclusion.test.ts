import assert from "node:assert/strict";
import { test, type TestContext } from "node:test";
import { matchedPair, openTab, player, workers } from "./match-client.js";

async function earlier(context: TestContext) {
  const [owner, peer] = await matchedPair(context, "text");
  assert.ok(owner && peer);
  await owner.command({ action: "leave", pairId: owner.scope.pairId });
  const report = async () => {
    const reply = await fetch(owner.url + "/reports", {
      method: "POST", headers: { cookie: owner.cookie, "Content-Type": "application/json" },
      body: JSON.stringify({ conversationId: owner.scope.conversationId, reason: "spam" }),
    });
    assert.equal(reply.status, 200);
  };
  // A fresh queue has no recent-partner history. The same identities have switched countries.
  const [first, second] = await workers(context);
  const a = await openTab(context, first, owner.cookie.replace("origin=BR", "origin=US"), { countryRoom: "BR", mode: "video" });
  const b = await openTab(context, second, peer.cookie.replace("origin=US", "origin=BR"), { countryRoom: "US", mode: "video" });
  return { a, b, first, second, report };
}

test("an earlier Report excludes only this pair across rooms, Modes and workers", async (context) => {
  const { a, b, first, second, report } = await earlier(context);
  await report();
  await Promise.all([a.start(), b.start()]);
  await Promise.all([a.wait("searching"), b.wait("searching")]);
  for (const [guest, url] of [[a, second], [b, first]] as const) {
    const stranger = await player(context, url, guest.group.countryRoom, guest === a ? "US" : "BR", "video");
    await stranger.start();
    for (const person of [guest, stranger]) {
      const { attemptId } = await person.wait("connecting");
      await person.command({ action: "acknowledge", attemptId });
    }
    assert.equal((await guest.wait("matched")).conversationId, (await stranger.wait("matched")).conversationId);
  }
});

test("a Report between acknowledgments restores both Searches without confirming the Reservation", async (context) => {
  const { a, b, report } = await earlier(context);
  await Promise.all([a.start(), b.start()]);
  const [one, two] = await Promise.all([a.wait("connecting"), b.wait("connecting")]);
  assert.ok((await a.command({ action: "acknowledge", attemptId: one.attemptId })).ok);
  await report();
  assert.deepEqual(await b.command({ action: "acknowledge", attemptId: two.attemptId }), { ok: false, reason: "stale" });
  for (const [guest, before] of [[a, one], [b, two]] as const) {
    const restored = await guest.wait("searching", before.version);
    assert.equal(restored.searchId, before.searchId);
    assert.equal(restored.startedAt, before.startedAt);
  }
});

test("repeat fallback waits for the latest distinct Report to expire and retries never extend it", async (context) => {
  const [owner, peer] = await matchedPair(context, "voice");
  assert.ok(owner && peer);
  const { conversationId, pairId } = owner.scope;
  await owner.command({ action: "next", pairId });
  const departed = await peer.wait("departed");

  // Age the two submissions independently. Redis still measures the real 15-second repeat wait.
  const expiry = Date.now() + 19_000;
  const submit = async (cookie: string) => {
    const response = await fetch(owner.url + "/reports", {
      method: "POST", headers: { cookie, "Content-Type": "application/json" },
      body: JSON.stringify({ conversationId, reason: "spam" }),
    });
    assert.equal(response.status, 200);
  };
  context.mock.timers.enable({ apis: ["Date"], now: expiry - 86_400_000 - 10_000 });
  await submit(owner.cookie);
  context.mock.timers.setTime(expiry - 86_400_000);
  await submit(peer.cookie);
  context.mock.timers.reset();
  await submit(owner.cookie);
  await peer.start(departed.version);
  const next = await peer.wait("connecting", departed.version, 21_000);
  assert.ok(Date.now() >= expiry);
  assert.equal(next.group.mode, "voice");
});
