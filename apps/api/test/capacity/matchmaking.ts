// Opt in with "nub --no-env-file test/capacity/matchmaking.ts distributed 200" from apps/api.
import assert from "node:assert/strict";
import { once } from "node:events";
import { setTimeout as delay } from "node:timers/promises";
import { measureResources, memoryAvailable, startLab } from "./fixture.js";
import { join, until, type Client } from "./queue-client.js";
import { exerciseDraws, recover } from "./queue-scenarios.js";

const [, , profile, requested] = process.argv;
const target = Number(requested);
assert.ok(profile === "distributed" || profile === "concentrated", "Choose distributed or concentrated");
assert.ok(Number.isInteger(target) && target >= 200 && target <= 5_000 && target % 2 === 0,
  "Use an even connection count from 200 to 5000");

const routes = [["BR", "US"], ["PT", "US"], ["BR", "JP"], ["PT", "JP"]] as const;
const modes = ["text", "voice", "video"] as const;
const nodes = await startLab();
const resources = measureResources(nodes);
const started = performance.now();
const waiting: Client[] = [];
const arrivals: Client[] = [];
const population: Client[] = [];
const draws: Client[] = [];

function checkpoint(phase: string) {
  const connections = [waiting, arrivals].map((side) => side.filter((p) => p.socket.connected).length);
  const identities = new Set(population.map((p) => p.cookie)).size;
  assert.deepEqual(connections, [target / 2, target / 2]);
  assert.equal(identities, target);
  console.log({ phase, profile, connections, identities, ...resources(),
    seconds: (performance.now() - started) / 1_000 });
}

async function ramp() {
  // Two disjoint sets of Origins. Every pair must span the two workers.
  for (let i = 0; i < target / 2; i += 60) {
    assert.ok(memoryAvailable() >= 1_536, "Insufficient free memory to continue");
    const batch = Array.from({ length: Math.min(60, target / 2 - i) }, (_, n) => i + n);
    await Promise.all(batch.map(async (index) => {
      const slot = profile === "distributed" ? Math.max(0, index - 6) : 0;
      const [from, to] = routes[Math.floor(slot / modes.length) % routes.length]!;
      const mode = modes[slot % modes.length]!;
      [waiting[index], arrivals[index]] = await Promise.all([
        join(nodes[0].url, from, { countryRoom: to, mode }),
        join(nodes[1].url, to, { countryRoom: from, mode }),
      ]);
    }));
  }
  population.push(...waiting, ...arrivals);
  checkpoint("confirmed sessions");
}

async function traffic() {
  // The first six contenders have distinct places within a single two-second draw.
  const oldest = waiting.slice(0, 6);
  const starts: number[] = [];
  for (const guest of oldest) {
    starts.push((await guest.start()).startedAt);
    await delay(5);
  }
  assert.equal(new Set(starts).size, oldest.length);
  assert.ok(starts.at(-1)! - starts[0]! < 2_000);
  await delay(2_050);
  for (let i = oldest.length; i < waiting.length; i += 125) {
    await Promise.all(waiting.slice(i, i + 125).map((p) => p.start()));
  }
  await until(() => waiting.every((p) => p.frames.at(-1)?.status === "searching"), "Missing search before arrival");
  checkpoint("waiting");

  // Each wave has a single reciprocal route and Mode. Reconcile both sides
  // without exposing a partner identifier or making a database observation.
  const paired = new Set<Client>();
  async function wave(batch: Client[]) {
    const first = batch[0]!;
    await Promise.all(batch.map((p) => p.start()));
    await Promise.all(batch.map((p) => p.wait("matched")));
    const winners = () => waiting.filter((p) => !paired.has(p) && p.frames.at(-1)?.status === "matched");
    await until(() => winners().length >= batch.length, "Unbalanced confirmations");
    const newlyMatched = winners();
    assert.equal(newlyMatched.length, batch.length);
    for (const p of newlyMatched) {
      assert.equal(p.origin, first.group.countryRoom);
      assert.deepEqual(p.group, { countryRoom: first.origin, mode: first.group.mode });
      paired.add(p);
    }
    return newlyMatched[0]!;
  }

  for (const arrival of arrivals.slice(0, 6)) {
    const winner = await wave([arrival]);
    assert.ok(oldest.includes(winner), "A later Guest displaced the early cohort");
    if (draws.length >= 2) assert.ok(winner === oldest[0], "A twice-passed Guest lost priority");
    oldest.splice(oldest.indexOf(winner), 1);
    draws.push(winner);
  }
  console.log({ draws: draws.map((guest) => waiting.indexOf(guest)) });

  for (const [from, to] of routes) for (const mode of modes) {
    const group = arrivals.slice(6).filter((p) =>
      p.origin === to && p.group.countryRoom === from && p.group.mode === mode);
    for (let i = 0; i < group.length; i += 125) await wave(group.slice(i, i + 125));
  }
  assert.equal(paired.size, waiting.length);
  await Promise.all(population.flatMap((p) => p.acknowledgments));
  checkpoint("matched");
}

function measure() {
  const attempts = new Set<string>();
  const pairs = new Set<string>();
  const reservation: number[] = [];
  const confirmation: number[] = [];
  for (const p of population) {
    const connecting = p.frames.filter((frame) => frame.status === "connecting");
    const matched = p.frames.filter((frame) => frame.status === "matched");
    assert.equal(connecting.length, 1, "Missing or duplicate reservation");
    assert.equal(matched.length, 1, "Missing or conflicting confirmation");
    const attempt = connecting[0]!;
    const pair = matched[0]!;
    assert.ok(attempt.controls && pair.controls && pair.version === attempt.version + 1);
    assert.equal(p.frames.at(-1)?.status, "matched");
    attempts.add(attempt.attemptId);
    pairs.add(pair.pairId);
    confirmation.push(pair.at - attempt.at);
  }
  assert.equal(attempts.size, target);
  assert.equal(pairs.size, target);
  for (const p of arrivals) {
    // The other side is already waiting. Include Start's round trip to the
    // server and publication delay as a conservative upper bound on reservation.
    reservation.push(p.frames.find((frame) => frame.status === "connecting")!.at - p.sent);
  }
  for (const [phase, times] of Object.entries({ reservation, confirmation })) {
    times.sort((a, b) => a - b);
    const percentile = (p: number) => Math.ceil(times[Math.ceil(times.length * p) - 1]!);
    console.log({ phase, count: times.length, p50: percentile(.5), p95: percentile(.95),
      p99: percentile(.99), max: percentile(1), overOneSecond: times.filter((t) => t > 1_000).length });
    if (phase === "reservation" && percentile(.95) > 1_000) process.exitCode = 1;
  }
}

try {
  await ramp();
  await traffic();
  measure();
  const probe = await exerciseDraws(draws, arrivals.slice(0, 6));
  checkpoint("before worker loss");
  const stopped = performance.now();
  const worker = nodes[1].worker;
  const exited = once(worker, "exit");
  assert.ok(worker.kill("SIGKILL"));
  await exited;
  await recover(stopped, nodes[0].url, waiting.slice(6), arrivals.slice(6), probe);
  const connected = population.filter((p) => p.socket.connected).length;
  // Of the six original callers used for races and repeats, only the queued one returns.
  assert.equal(connected, target - 5);
  console.log({ connected, workerDisconnects: target / 2, resumed: target / 2 - 5, ...resources() });
} finally {
  for (const guest of population) guest.socket.disconnect();
  for (const { worker } of nodes) worker.kill();
}
