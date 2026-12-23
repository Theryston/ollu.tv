import { guest, startApi } from "./presence-client.js";
import { reportConversationsSchema } from "@ollu/contracts";
import assert from "node:assert/strict";
import { test } from "node:test";
import { matchedPair, player } from "./match-client.js";

async function picker(url: string, cookie: string) {
  const response = await fetch(url + "/reports/conversations", { headers: { cookie } });
  assert.equal(response.status, 200);
  return reportConversationsSchema.parse(await response.json());
}

test("a Guest can identify a recent encounter without seeing private participant details", async (context) => {
  const [owner, peer] = await matchedPair(context, "voice");
  assert.ok(owner && peer);
  const { conversationId, pairId } = owner.scope;
  await owner.command({ action: "leave", pairId });
  const list = await picker(peer.url, peer.cookie);
  assert.ok(Array.isArray(list) && list.length === 1);
  const { startedAt, endedAt } = list[0]!;
  assert.ok(startedAt > 0 && endedAt !== null && endedAt >= startedAt);
  assert.deepEqual(list, [{ conversationId, mode: "voice", partner: { country: "BR" }, startedAt, endedAt }]);
});

function submit(url: string, cookie: string, input: unknown) {
  return fetch(url + "/reports", {
    method: "POST", headers: { cookie, "Content-Type": "application/json" },
    body: JSON.stringify(input),
  });
}

test("a lost reply and simultaneous retries across workers leave each participant one Report", async (context) => {
  const [owner, peer] = await matchedPair(context, "text");
  assert.ok(owner && peer);
  const { conversationId, pairId } = owner.scope;
  await owner.command({ action: "leave", pairId });
  const input = { conversationId, reason: "other", comment: "A synthetic case" };
  const attempts = await Promise.all([owner.url, owner.alternateUrl].map((url) => submit(url, owner.cookie, input)));
  for (const attempt of attempts) {
    assert.equal(attempt.status, 200);
    assert.deepEqual(await attempt.json(), { status: "saved" });
  }
  assert.deepEqual(await picker(owner.url, owner.cookie), []);
  assert.equal((await submit(owner.url, owner.cookie, input)).status, 200);
  assert.equal((await submit(peer.url, peer.cookie, { conversationId, reason: "spam" })).status, 200);
  assert.deepEqual(await picker(peer.url, peer.cookie), []);
});

test("only the participants may report with a valid reason and no identity overrides", async (context) => {
  const [owner] = await matchedPair(context, "video");
  assert.ok(owner);
  const { url, cookie, scope: { conversationId, pairId } } = owner;
  await owner.command({ action: "leave", pairId });
  const input = { conversationId, reason: "spam" };
  const other = await guest(url);
  assert.deepEqual(await picker(url, other), []);
  for (const token of ["", other]) assert.equal((await submit(url, token, input)).status, 403);
  for (const invalid of [{ conversationId }, { ...input, reason: "invented" }, { ...input, reportedId: conversationId },
    { ...input, comment: "x".repeat(2_001) }, { ...input, comment: "\0" }]) {
    assert.equal((await submit(url, cookie, invalid)).status, 400);
  }
  assert.equal((await picker(url, cookie)).length, 1);
});

test("a Report can arrive one millisecond before expiry and be retried after the deadline", async (context) => {
  const [owner, peer] = await matchedPair(context, "video");
  assert.ok(owner && peer);
  const { url, cookie, scope: { conversationId, pairId } } = owner;
  await owner.command({ action: "leave", pairId });
  const [recent] = await picker(url, cookie);
  assert.ok(recent?.endedAt);
  const deadline = recent.endedAt + 600_000;
  context.mock.timers.enable({ apis: ["Date"], now: deadline - 1 });
  const input = { conversationId, reason: "privacy" };
  assert.equal((await picker(url, peer.cookie)).length, 1);
  assert.equal((await submit(url, cookie, input)).status, 200);
  context.mock.timers.setTime(deadline);
  assert.deepEqual(await picker(url, peer.cookie), []);
  assert.equal((await submit(url, peer.cookie, input)).status, 410);
  context.mock.timers.setTime(deadline + 1);
  assert.equal((await submit(url, peer.cookie, input)).status, 410);
  assert.equal((await submit(url, cookie, input)).status, 200);
});

test("reporting the active Conversation across workers returns home and gives the peer an ordinary departure", async (context) => {
  const [owner, peer] = await matchedPair(context, "video");
  assert.ok(owner && peer);
  const { conversationId } = owner.scope;
  const [active] = await picker(owner.url, owner.cookie);
  assert.equal(active?.endedAt, null);
  const input = { conversationId, reason: "other" };
  assert.equal((await submit(owner.url, owner.cookie, input)).status, 200);
  await owner.wait("idle", (await owner.wait("matched")).version);
  const departure = await peer.wait("departed");
  assert.equal(departure.pairId, peer.scope.pairId);
  const [recent] = await picker(peer.url, peer.cookie);
  assert.ok(recent?.endedAt);
  assert.equal((await peer.start(departure.version)).ok, true);
  assert.equal((await submit(owner.alternateUrl, owner.cookie, input)).status, 200);
  await peer.wait("searching", departure.version);
});

test("another worker completes a committed Report when the submitting worker misses the live Match", async (context) => {
  const [owner, peer] = await matchedPair(context, "text");
  assert.ok(owner && peer);
  const matched = await owner.wait("matched");
  // Isolate the writer from the live namespace to reproduce a commit without a Redis transition.
  const isolated = await startApi(context);
  const input = { conversationId: owner.scope.conversationId, reason: "spam" };
  assert.equal((await submit(isolated, owner.cookie, input)).status, 200);
  await owner.wait("idle", matched.version);
  assert.equal((await peer.wait("departed")).pairId, peer.scope.pairId);
});

test("a PostgreSQL write rejection leaves the active Match available for retry", async (context) => {
  const [owner, peer] = await matchedPair(context, "text");
  assert.ok(owner && peer);
  const db = new URL(process.env.DATABASE_URL!);
  db.searchParams.set("options", "-c default_transaction_read_only=on");
  const previous = process.env;
  process.env = { ...previous, DATABASE_URL: db.href };
  context.after(() => { process.env = previous; });
  const reader = await startApi(context, process.env.PRESENCE_NAMESPACE);
  const input = { conversationId: owner.scope.conversationId, reason: "other" };
  assert.equal((await picker(reader, owner.cookie)).length, 1);
  assert.equal((await submit(reader, owner.cookie, input)).status, 500);
  assert.equal((await picker(owner.url, owner.cookie))[0]?.endedAt, null);
  assert.equal((await submit(owner.url, owner.cookie, input)).status, 200);
  assert.equal((await peer.wait("departed")).pairId, peer.scope.pairId);
});

test("two encounters keep independent deadlines after Next", async (context) => {
  const [owner] = await matchedPair(context, "text");
  assert.ok(owner);
  const { url, cookie } = owner;
  await owner.command({ action: "next", pairId: owner.scope.pairId });
  const newcomer = await player(context, url, "US", "BR");
  await newcomer.start();
  for (const guest of [owner, newcomer]) {
    const { attemptId } = await guest.wait("connecting", guest === owner ? (await owner.wait("matched")).version : -1);
    await guest.command({ action: "acknowledge", attemptId });
  }
  const second = await newcomer.wait("matched");
  await newcomer.command({ action: "leave", pairId: second.pairId });
  const [latest, earlier] = await picker(url, cookie);
  assert.ok(latest?.endedAt && earlier?.endedAt && latest.endedAt > earlier.endedAt);
  assert.equal(latest.conversationId, second.conversationId);
  assert.equal(earlier.conversationId, owner.scope.conversationId);
  context.mock.timers.enable({ apis: ["Date"], now: earlier.endedAt + 600_000 });
  assert.deepEqual(await picker(url, cookie), [latest]);
  assert.equal((await submit(url, cookie, { conversationId: earlier.conversationId, reason: "spam" })).status, 410);
  assert.equal((await submit(url, cookie, { conversationId: latest.conversationId, reason: "spam" })).status, 200);
});
