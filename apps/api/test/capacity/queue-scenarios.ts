import assert from "node:assert/strict";
import { until, type Client } from "./queue-client.js";

function currentPair(guest: Client) {
  const view = guest.frames.at(-1);
  assert.ok(view?.status === "matched");
  return view;
}

async function quietRepeat(one: Client, two: Client) {
  const a = currentPair(one);
  const b = currentPair(two);
  const next = { action: "next", pairId: a.pairId } as const;
  const search = await one.expectView(next, "searching");
  assert.deepEqual(await one.command(next), { ok: false, reason: "stale" });
  const departed = await two.wait("departed", b.version);
  const back = await two.start(departed.version);
  await Promise.all([one.wait("waiting-for-new", search.version), two.wait("waiting-for-new", back.version)]);
  const reserved = await two.wait("connecting", back.version, 17_000);
  const repeatMs = reserved.at - two.sent;
  assert.ok(repeatMs >= 15_000);
  const first = await one.wait("matched", search.version);
  const second = await two.wait("matched", reserved.version);
  assert.notEqual(first.pairId, a.pairId);
  assert.notEqual(second.pairId, b.pairId);
  console.log({ repeatMs: Math.ceil(repeatMs), afterIntentionalWaitMs: Math.ceil(repeatMs - 15_000) });
}

export async function exerciseDraws(winners: Client[], callers: Client[]) {
  await quietRepeat(winners[0]!, callers[0]!);

  // Retire the six known pairs individually. Only the corresponding winner
  // should depart. Start three of them together for two fresh draws.
  const home: number[] = [];
  const departed: number[] = [];
  for (const [i, caller] of callers.entries()) {
    const peer = winners[i]!;
    const pair = currentPair(peer);
    const idle = await caller.expectView({ action: "leave", pairId: currentPair(caller).pairId }, "idle");
    const left = await peer.wait("departed", pair.version);
    assert.equal(left.pairId, pair.pairId);
    home.push(idle.version);
    departed.push(left.version);
  }
  const candidates = winners.slice(0, 3);
  const entries = await Promise.all(candidates.map((guest, i) => guest.start(departed[i])));
  assert.ok(Math.max(...entries.map((v) => v.startedAt)) - Math.min(...entries.map((v) => v.startedAt)) < 2_000);
  await until(() => candidates.every((p) => p.frames.at(-1)?.status === "searching"), "Missing draw candidates");
  for (const i of [4, 5]) {
    const caller = callers[i]!;
    const search = await caller.start(home[i]);
    await caller.wait("matched", search.version);
    await until(() => candidates.some((p) => p.frames.at(-1)?.status === "matched"), "Draw did not progress");
    candidates.splice(candidates.findIndex((p) => p.frames.at(-1)?.status === "matched"), 1);
  }

  // The sole twice-passed candidate's original partner now arrives. A new
  // alternative must win even though the recent partner has priority.
  const promoted = candidates[0]!;
  const index = winners.indexOf(promoted);
  const newcomer = winners[3]!;
  const recent = callers[index]!;
  const fresh = await newcomer.start(departed[3]);
  await newcomer.wait("searching", fresh.version - 1);
  const previous = await recent.start(home[index]);
  await Promise.all([newcomer.wait("matched", fresh.version), recent.wait("matched", previous.version)]);
  assert.equal(promoted.frames.at(-1)?.status, "searching");

  const silent = callers[3]!;
  silent.automatic = false;
  const search = await silent.start(home[3]);
  const frozen = await silent.wait("connecting", search.version);
  const partner = await promoted.wait("connecting", entries[index]!.version);
  const restored = await promoted.wait("searching", partner.version, 6_500);
  const releaseMs = restored.at - silent.sent;
  assert.ok(releaseMs >= 5_000);
  assert.equal(restored.searchId, entries[index]!.searchId);
  assert.equal(restored.startedAt, entries[index]!.startedAt);
  await silent.wait("suspended", frozen.version);
  assert.deepEqual(await silent.command({ action: "acknowledge", attemptId: frozen.attemptId }),
    { ok: false, reason: "stale" });

  const next = (index + 1) % 3;
  const other = callers[next]!;
  promoted.automatic = other.automatic = false;
  const arrival = await other.start(home[next]);
  const a = await promoted.wait("connecting", restored.version);
  const b = await other.wait("connecting", arrival.version);
  assert.notEqual(a.attemptId, partner.attemptId);
  const ack = { action: "acknowledge", attemptId: a.attemptId } as const;
  const accepted = await promoted.command(ack);
  assert.ok(accepted.ok && accepted.view.status === "connecting");
  assert.deepEqual(await promoted.command(ack), accepted);
  const final = { action: "acknowledge", attemptId: b.attemptId } as const;
  const [confirm, cancel] = await Promise.all([
    other.command(final), promoted.command({ action: "cancel", searchId: a.searchId }),
  ]);
  assert.notEqual(confirm.ok, cancel.ok);
  if (confirm.ok) {
    assert.equal(confirm.view.status, "matched");
    assert.deepEqual(cancel, { ok: false, reason: "stale" });
    await Promise.all([promoted.wait("matched", a.version), other.wait("matched", b.version)]);
  } else {
    assert.equal(confirm.reason, "stale");
    assert.ok(cancel.ok && cancel.view.status === "idle");
    const retry = await other.wait("searching", b.version);
    await other.expectView({ action: "cancel", searchId: retry.searchId }, "idle");
    await Promise.all([promoted.wait("idle", a.version), other.wait("idle", retry.version)]);
    assert.ok(!promoted.frames.some((f) => f.version > a.version && f.status === "matched"));
    assert.ok(!other.frames.some((f) => f.version > b.version && f.status === "matched"));
  }
  assert.deepEqual(await other.command(final), { ok: false, reason: "stale" });
  console.log({ preferredNewPartner: true, releaseMs: Math.ceil(releaseMs), race: cancel.ok ? "cancel" : "confirm" });

  const remaining = (index + 2) % 3;
  const queued = callers[remaining]!;
  const original = await queued.start(home[remaining]);
  await queued.wait("searching", original.version - 1);
  return { queued, original, partner: winners[4]!, departed: departed[4]! };
}

// Exclude the six pairs used for races and repeats. All other pairs still have
// one controlling tab on each worker when the second process is killed.
export async function recover(
  stopped: number, survivor: string, first: Client[], second: Client[],
  probe: Awaited<ReturnType<typeof exerciseDraws>>,
) {
  const before = [...first, ...second].map((p) => ({ guest: p, pair: currentPair(p) }));
  const elapsed = () => Math.ceil(performance.now() - stopped);
  await until(() => first.every((guest) => guest.frames.at(-1)?.status === "reconnecting"),
    "Missing worker loss notification");
  assert.ok(second.every((p) => !p.socket.connected));
  const detectedMs = elapsed();
  for (const { guest, pair } of before.slice(0, first.length)) {
    const pending = await guest.wait("reconnecting", pair.version);
    assert.equal(pending.pairId, pair.pairId);
    assert.deepEqual(pending.partner, pair.partner);
  }

  async function restoreSearch() {
    const { queued, original, partner, departed } = probe;
    const search = await queued.reconnect(survivor, "searching");
    assert.equal(search.searchId, original.searchId);
    assert.equal(search.startedAt, original.startedAt);
    const queueResumedMs = elapsed();
    const fresh = await partner.start(departed);
    await Promise.all([queued.wait("matched", search.version), partner.wait("matched", fresh.version)]);
    return { queueResumedMs, queueMatchedMs: elapsed() };
  }

  async function restorePairs() {
    for (let i = 0; i < second.length; i += 100) {
      await Promise.all(second.slice(i, i + 100).map((p) => p.reconnect(survivor, "matched")));
    }
    await until(() => before.every(({ guest, pair }) => {
      const now = guest.frames.at(-1);
      return now?.status === "matched" && now.version > pair.version && now.controls;
    }), "Missing pair after resume");
    return elapsed();
  }
  const [searchTimes, recoveredMs] = await Promise.all([restoreSearch(), restorePairs()]);
  for (const { guest, pair } of before) {
    assert.ok(guest.socket.connected);
    const resumed = currentPair(guest);
    assert.equal(resumed.pairId, pair.pairId);
    assert.deepEqual(resumed.partner, pair.partner);
    for (const frame of guest.frames) {
      if (frame.version <= pair.version) continue;
      assert.ok(frame.status === "reconnecting" || frame.status === "matched");
      assert.equal(frame.pairId, pair.pairId);
    }
  }
  console.log({ detectedMs, ...searchTimes, recoveredMs, pairsRecovered: first.length });

  // A one-sided Leave must account for exactly one departure on the opposite
  // side. A duplicate assignment or a broken link can otherwise go unnoticed.
  for (let i = 0; i < second.length; i += 125) {
    const batch = second.slice(i, i + 125);
    await Promise.all(batch.map((p) =>
      p.expectView({ action: "leave", pairId: currentPair(p).pairId }, "idle")));
    const departures = () => first.filter((p) => p.frames.at(-1)?.status === "departed").length;
    await until(() => departures() >= i + batch.length, "Missing departure after Leave");
    assert.equal(departures(), i + batch.length);
  }
  for (const { guest, pair } of before.slice(0, first.length)) {
    const departures = guest.frames.filter((frame) => frame.status === "departed");
    assert.equal(departures.length, 1);
    assert.equal(departures[0]!.pairId, pair.pairId);
  }
  console.log({ departures: first.length });
}
