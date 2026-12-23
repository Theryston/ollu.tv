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

test("recent partners wait 15 seconds together and reconnect automatically in a quiet queue", async (context) => {
  const [first, second] = await workers(context);
  const a = await player(context, first, "BR", "US");
  const b = await player(context, second, "US", "BR");
  await Promise.all([a.start(), b.start()]);
  const [paired] = await Promise.all([confirm(a), confirm(b)]);
  const search = await a.command({ action: "next", pairId: paired.pairId });
  assert.ok(search.ok && search.view.status === "searching");
  const departed = await b.wait("departed");
  await new Promise((resolve) => setTimeout(resolve, 1_000));
  const together = Date.now();
  await b.start(departed.version);
  const [one, two] = await Promise.all([a.wait("waiting-for-new"), b.wait("waiting-for-new")]);
  assert.deepEqual(one, { ...search.view, status: "waiting-for-new", version: one.version });
  const repeat = await a.wait("connecting", one.version, 17_000);
  assert.ok(Date.now() - together >= 15_000);
  assert.equal(repeat.startedAt, one.startedAt);
  assert.equal(repeat.searchId, one.searchId);
  const [again] = await Promise.all([confirm(a, one.version), confirm(b, two.version)]);
  assert.notEqual(again.pairId, paired.pairId);
  assert.ok(again.conversationId && again.conversationId !== paired.conversationId);
});

test("a new alternative for either Guest takes precedence even after a Mode switch", async (context) => {
  const [first, second] = await workers(context);
  const a = await player(context, first, "BR", "US");
  const b = await player(context, second, "US", "BR");
  await Promise.all([a.start(), b.start()]);
  const [one, two] = await Promise.all([confirm(a), confirm(b)]);
  for (const [visitor, pair] of [[a, one], [b, two]] as const) {
    const idle = await visitor.command({ action: "leave", pairId: pair.pairId });
    assert.ok(idle.ok && idle.view.status === "idle");
    visitor.group.mode = "video";
    await visitor.socket.timeout(3_000).emitWithAck("presence:select", visitor.group);
    assert.ok((await visitor.start(idle.view.version)).ok);
  }
  const [waiting, recent] = await Promise.all([a.wait("waiting-for-new"), b.wait("waiting-for-new")]);
  const newcomer = await player(context, first, "rio", "US", "video");
  await newcomer.start();
  const [matched] = await Promise.all([confirm(b, recent.version), confirm(newcomer)]);
  assert.equal(matched.partner.city, "Rio de Janeiro");
  const alone = await a.wait("searching", waiting.version);
  assert.deepEqual(alone, { ...waiting, version: alone.version, status: "searching" });
});

test("when two repeats become eligible together, the earlier encounter wins even after joining last", async (context) => {
  const [first, second] = await workers(context);
  const visitor = await player(context, first, "US", "BR");
  const old = await player(context, second, "rio", "US");
  const recent = await player(context, first, "recife", "US");
  await Promise.all([visitor.start(), old.start()]);
  const [initial] = await Promise.all([confirm(visitor), confirm(old)]);
  await visitor.command({ action: "next", pairId: initial.pairId });
  await recent.start();
  const [last] = await Promise.all([confirm(visitor, initial.version), confirm(recent)]);
  const idle = await visitor.command({ action: "leave", pairId: last.pairId });
  assert.ok(idle.ok && idle.view.status === "idle");
  for (const guest of [recent, old]) {
    await guest.start((await guest.wait("departed")).version);
    await guest.wait("searching", (await guest.wait("departed")).version);
  }
  await visitor.start(idle.view.version);
  const wait = await visitor.wait("waiting-for-new");
  await visitor.wait("connecting", wait.version, 17_000);
  const [again] = await Promise.all([confirm(visitor, wait.version), confirm(old, (await old.wait("departed")).version)]);
  assert.equal(again.partner.city, "Rio de Janeiro");
});

test("a confirmed encounter drops out at 24 hours and wakes both searches without a new arrival", async (context) => {
  // Start near the retention boundary. Reservation and shared-wait timers still use real time.
  const previous = process.env;
  process.env = { ...previous, LOCAL_TEST_ENCOUNTER_AGE_MS: String(24 * 60 * 60 * 1_000 - 3_000) };
  const [first, second] = await workers(context);
  context.after(() => { process.env = previous; });
  const a = await player(context, first, "BR", "US");
  const b = await player(context, second, "US", "BR");
  await Promise.all([a.start(), b.start()]);
  const start = Date.now();
  const [paired] = await Promise.all([confirm(a), confirm(b)]);
  await a.command({ action: "next", pairId: paired.pairId });
  await b.start((await b.wait("departed")).version);
  const [one, two] = await Promise.all([a.wait("waiting-for-new"), b.wait("waiting-for-new")]);
  await a.wait("connecting", one.version, 4_500);
  assert.ok(Date.now() - start >= 3_000);
  await Promise.all([confirm(a, one.version), confirm(b, two.version)]);
});

test("a new option interrupts the shared wait for a Guest passed over for that option", async (context) => {
  const [first, second] = await workers(context);
  const visitor = await player(context, first, "US", "BR");
  const a = await player(context, second, "rio", "US");
  const b = await player(context, first, "recife", "US");
  await Promise.all([visitor.start(), a.start()]);
  const [initial] = await Promise.all([confirm(visitor), confirm(a)]);
  await visitor.command({ action: "next", pairId: initial.pairId });
  await b.start();
  const [last] = await Promise.all([confirm(visitor, initial.version), confirm(b)]);
  const idle = await visitor.command({ action: "leave", pairId: last.pairId });
  assert.ok(idle.ok && idle.view.status === "idle");
  for (const guest of [a, b]) await guest.start((await guest.wait("departed")).version);
  await visitor.start(idle.view.version);
  const wait = await visitor.wait("waiting-for-new");
  await new Promise((resolve) => setTimeout(resolve, 1_000));
  const newcomer = await player(context, second, "US", "BR");
  const interrupted = Date.now();
  await newcomer.start();
  await newcomer.wait("connecting");
  const current = await a.start();
  const winner = current.ok && current.view.status === "connecting" ? a : b;
  await Promise.all([confirm(newcomer), confirm(winner, (await winner.wait("waiting-for-new")).version)]);
  await visitor.wait("connecting", wait.version, 17_000);
  assert.ok(Date.now() - interrupted >= 15_000);
});

test("only confirmed encounters count toward either Guest's most recent ten", async (context) => {
  const [first, second] = await workers(context, 30);
  const a = await player(context, first, "BR", "US");
  const b = await player(context, second, "US", "BR");
  await Promise.all([a.start(), b.start()]);
  const [one, two] = await Promise.all([confirm(a), confirm(b)]);

  async function home(guest: Guest, pairId: string) {
    const reply = await guest.command({ action: "leave", pairId });
    assert.ok(reply.ok && reply.view.status === "idle");
    return reply.view.version;
  }

  async function meetOthers(guest: Guest, version: number, count: number) {
    for (let i = 0; i < count; i++) {
      const other = guest === a ? await player(context, second, "US", "BR") : await player(context, first, "BR", "US");
      await Promise.all([guest.start(version), other.start()]);
      const [pair] = await Promise.all([confirm(guest, version), confirm(other)]);
      version = await home(guest, pair.pairId);
    }
    return version;
  }

  const idleA = await home(a, one.pairId);
  const idleB = await home(b, two.pairId);
  const ten = await meetOthers(a, idleA, 10);
  const nine = await meetOthers(b, idleB, 9);

  // A canceled reservation with just one acknowledgment must not evict the tenth encounter.
  const canceled = await player(context, first, "BR", "US");
  await Promise.all([b.start(nine), canceled.start()]);
  const attempt = await b.wait("connecting", nine);
  await b.command({ action: "acknowledge", attemptId: attempt.attemptId });
  await canceled.command({ action: "cancel", searchId: (await canceled.wait("connecting")).searchId });
  await b.wait("searching", attempt.version);
  await a.start(ten);
  const [recentA, recentB] = await Promise.all([a.wait("waiting-for-new"), b.wait("waiting-for-new")]);
  const stop = await a.command({ action: "cancel", searchId: recentA.searchId });
  assert.ok(stop.ok && stop.view.status === "idle");
  const last = await player(context, first, "BR", "US");
  await last.start();
  const [paired] = await Promise.all([confirm(b, recentB.version), confirm(last)]);
  await b.command({ action: "next", pairId: paired.pairId });
  await a.start(stop.view.version);
  await Promise.all([confirm(a, stop.view.version), confirm(b, paired.version)]);
});

test("simultaneous Next and Leave can create at most one new search", async (context) => {
  const [first, second] = await workers(context);
  const a = await player(context, first, "BR", "US");
  const b = await player(context, second, "US", "BR");
  await Promise.all([a.start(), b.start()]);
  const [one, two] = await Promise.all([confirm(a), confirm(b)]);
  const [next, leave, other] = await Promise.all([
    a.command({ action: "next", pairId: one.pairId }),
    a.command({ action: "leave", pairId: one.pairId }),
    b.command({ action: "next", pairId: two.pairId }),
  ]);
  assert.notEqual(next.ok, leave.ok);
  assert.ok(!next.ok || !other.ok);
  if (next.ok) {
    assert.deepEqual(await a.start(), next);
    await b.wait("departed");
  } else {
    assert.ok(leave.ok && leave.view.status === "idle");
    if (other.ok) assert.deepEqual(await b.start(), other);
    else await b.wait("departed");
  }
});
