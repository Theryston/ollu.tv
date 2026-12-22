// Opt in with "nub test/capacity/run.ts distributed 200" from apps/api.
import assert from "node:assert/strict";
import { once } from "node:events";
import { readFileSync } from "node:fs";
import { cpus } from "node:os";
import { setTimeout as delay } from "node:timers/promises";
import { isDeepStrictEqual } from "node:util";
import {
  availableCountriesSchema, presenceRevisionSchema, presenceViewSchema, type PresenceGroup, type PresenceView,
} from "@ollu/contracts";
import { io, type Socket } from "socket.io-client";
import { guest, nextEvent } from "../presence-client.js";
import { startLab } from "./fixture.js";

const [, , profile, requested] = process.argv;
const target = Number(requested);
assert.ok(profile === "distributed" || profile === "concentrated", "Choose distributed or concentrated");
assert.ok(Number.isInteger(target) && target >= 200 && target <= 5_000 && target % 20 === 0,
  "Use a multiple of 20 from 200 to 5000");

const groups: PresenceGroup[] = [
  { countryRoom: "BR", mode: "text" }, { countryRoom: "BR", mode: "voice" },
  { countryRoom: "BR", mode: "video" }, { countryRoom: "US", mode: "text" },
  { countryRoom: "US", mode: "voice" }, { countryRoom: "US", mode: "video" },
];
const origins = [
  ["salvador", "BR"], ["new-york", "US"], ["PT", "PT"], ["JP", "JP"], ["unknown", undefined],
] as const;

type Tab = { socket: Socket; node: number; received: number; view?: PresenceView; countries?: string[] };
type Guest = {
  index: number; cookie: string; country?: string; group: number; revision?: number; tabs: Tab[];
};
type Change = { start: number; accepted: number; affected: number[] };

const nodes = await startLab();
const population: Guest[] = [];
const observers: Guest[] = [];
const samples = new Map<string, number[]>();
const started = performance.now();
const cpuStart = cpuTime();
let messages = 0;
let quietUntil = 0;
let unchangedGroups = new Set<number>();

async function subscribe(person: Guest, node: number, saved = person.group) {
  const socket = io(nodes[node]!.url, {
    transports: ["websocket"], extraHeaders: { Cookie: person.cookie }, reconnection: false,
  });
  const tab: Tab = { socket, node, received: 0 };
  person.tabs.push(tab);
  socket.onAny((name, message: unknown) => {
    if (name === "match:view") assert.deepEqual(message, { status: "idle", version: 0 });
    else assert.ok(name === "presence:view" || name === "presence:countries");
  });
  socket.on("presence:countries", (data: unknown) => {
    const countries = availableCountriesSchema.parse(data);
    assert.notDeepEqual(countries, tab.countries, "Unchanged countries were sent twice");
    tab.countries = countries;
  });
  socket.on("connect_error", () => assert.fail("Failed to connect"));
  socket.on("presence:view", (data: unknown) => {
    tab.received = performance.now();
    const view = presenceViewSchema.parse(data);
    if (observers.includes(person)) {
      assert.ok(tab.received >= quietUntil, "Observer received an early or unexpected change");
      assert.ok(!unchangedGroups.has(person.group), "Unrelated group received an update");
      assert.deepEqual(view.group, groups[person.group]);
    }
    assert.equal(view.origin.precision === "unknown" ? undefined : view.origin.country, person.country);
    if (person.country === "BR" || person.country === "US") {
      assert.equal(view.origin.precision, "city");
      assert.equal(view.origin.city, person.country === "BR" ? "Salvador" : "New York");
    }
    tab.view = view;
    messages++;
  });
  await nextEvent(socket, "connect");
  const start = performance.now();
  const ack: unknown = await socket.timeout(10_000).emitWithAck("presence:resume", groups[saved]);
  const revision = presenceRevisionSchema.parse(ack);
  if (person.revision === undefined) person.revision = revision;
  else assert.equal(revision, person.revision);
  return { start, accepted: performance.now(), affected: [person.group] };
}

async function join(index: number, group: number, observer = false) {
  const node = Math.floor(index / 6) % 2;
  const [origin, country] = origins[observer ? 4 : index % origins.length]!;
  const cookie = await guest(nodes[node]!.url);
  const person: Guest = { index, cookie: `${cookie}; ollu.origin=${origin}`, country, group, tabs: [] };
  population.push(person);
  if (observer) observers.push(person);
  const change = await subscribe(person, node);
  if (!observer && index < target / 20) await subscribe(person, 1 - node);
  return change;
}

async function move(person: Guest, destination: number) {
  const affected = [person.group, destination];
  person.group = destination;
  const start = performance.now();
  const ack: unknown = await person.tabs[0]!.socket.timeout(10_000)
    .emitWithAck("presence:select", groups[destination]);
  const revision = presenceRevisionSchema.parse(ack);
  assert.ok(person.revision !== undefined && revision > person.revision, "Selection revision did not advance");
  person.revision = revision;
  return { start, accepted: performance.now(), affected };
}

function expected() {
  const totals = groups.map(() => ({ online: 0, countries: {} as Record<string, number> }));
  for (const { group, country, tabs } of population) {
    if (!tabs.length) continue;
    const total = totals[group]!;
    total.online++;
    if (country) total.countries[country] = (total.countries[country] ?? 0) + 1;
  }
  return totals;
}

function expectedView({ group, country }: Guest, totals: ReturnType<typeof expected>) {
  // Observers without an origin still measure the whole selected group.
  let { online, countries } = totals[group]!;
  const { countryRoom, mode } = groups[group]!;
  if (country) {
    const reverse = groups.findIndex((other) => other.countryRoom === country && other.mode === mode);
    const count = totals[reverse]?.countries[countryRoom] ?? 0;
    // Domestic totals already include the viewer.
    online = country === countryRoom ? count : count + 1;
    countries = { [country]: 1 };
    if (count) countries[countryRoom] = count;
  }
  // Only the BR and US fixtures have city estimates.
  const cities = (["BR", "US"] as const)
    .filter((code) => countries[code] && (!country || code === countryRoom))
    .map((code) => ({ country: code, city: code === "BR" ? "Salvador" : "New York", count: countries[code] }));
  return { online, countries, cities };
}

async function settle(people = observers, timeout = 10_000) {
  const totals = expected();
  const countries = Array.from(new Set(totals.flatMap((group) => Object.keys(group.countries)))).sort();
  const checks = people.map((person) => ({ person, total: expectedView(person, totals) }));
  const deadline = performance.now() + timeout;
  for (;;) {
    const pending = checks.find(({ person, total }) => person.tabs.some(({ socket, view, countries: available }) => {
      assert.ok(socket.connected, "Unexpected disconnection");
      return !isDeepStrictEqual(countries, available) || !view || view.revision !== person.revision || view.online !== total.online ||
        view.cities.length !== total.cities.length || total.cities.some(({ country, city, count }) =>
          !view.cities.some((point) => point.country === country && point.city === city && point.count === count)) ||
        !isDeepStrictEqual(view.group, groups[person.group]) || !isDeepStrictEqual(view.countries, total.countries);
    }));
    if (!pending) return;
    assert.ok(performance.now() < deadline,
      `Group ${pending.person.group} did not converge to ${JSON.stringify(pending.total)}`);
    await delay(25);
  }
}

async function measure(phase: string, changes: Change[]) {
  await settle();
  const times = samples.get(phase) ?? [];
  // Each wave changes its groups in one direction. The final aggregate proves
  // every change is visible even when a broadcast combines many updates.
  for (const { start, accepted, affected } of changes) {
    const received = Math.max(...observers.filter((o) => affected.includes(o.group)).map((o) => o.tabs[0]!.received));
    assert.ok(received >= start, "Missing or early update");
    times.push(received - start);
    if (phase !== "departure") {
      const ack = samples.get("ack") ?? [];
      ack.push(accepted - start);
      samples.set("ack", ack);
    }
  }
  samples.set(phase, times);
}

function cpuTime() {
  const times = cpus().map(({ times }) => times);
  return {
    idle: times.reduce((sum, t) => sum + t.idle, 0),
    total: times.reduce((sum, t) => sum + t.idle + t.irq + t.nice + t.sys + t.user, 0),
  };
}

async function checkpoint(phase: string) {
  await settle(population);
  const connections = nodes.map((_, index) =>
    population.reduce((sum, p) => sum + p.tabs.filter((tab) => tab.node === index).length, 0));
  const totals = expected();
  const cpu = cpuTime();
  const rss = [process.pid, ...nodes.map(({ worker }) => worker.pid)].map((pid) => {
    if (!pid || nodes.some(({ worker }) => worker.pid === pid && worker.killed)) return null;
    const peak = readFileSync(`/proc/${pid}/status`, "utf8").match(/VmHWM:\s+(\d+)/);
    return Math.round(Number(peak?.[1]) / 1_024);
  });
  console.log(JSON.stringify({
    phase, seconds: (performance.now() - started) / 1_000, connections, messages,
    availableMiB: memoryAvailable(), peakRssMiB: rss,
    hostCpuPercent: Math.round(100 * (1 - (cpu.idle - cpuStart.idle) / (cpu.total - cpuStart.total))),
    identities: totals.reduce((n, group) => n + group.online, 0), totals,
  }));
  return connections[0]! + connections[1]!;
}

function memoryAvailable() {
  const value = readFileSync("/proc/meminfo", "utf8").match(/MemAvailable:\s+(\d+)/);
  return Math.round(Number(value?.[1]) / 1_024);
}

async function run() {
  console.log({ profile, target, availableMiB: memoryAvailable() });
  const initial = (i: number) => profile === "distributed" ? i % groups.length : 0;
  await Promise.all(Array.from({ length: 12 }, (_, i) => join(i, initial(i), true)));
  await settle();
  const actors = target - observers.length - target / 20;
  for (let offset = 0; offset < actors; offset += 125) {
    assert.ok(memoryAvailable() >= 1_536, "Insufficient free memory to continue");
    const batch = Array.from({ length: Math.min(125, actors - offset) }, (_, i) => i + offset);
    await measure("arrival", await Promise.all(batch.map((i) => join(i, initial(i)))));
  }
  assert.equal(await checkpoint("peak"), target);
  assert.equal(population.length, target - target / 20);
  await delay(12_000);
  assert.equal(await checkpoint("sustained"), target);
  const guests = population.slice(12).sort((a, b) => a.index - b.index);
  if (profile === "concentrated") {
    // Keep all sockets together at peak, then station an observer pair in each group.
    const relocate = observers.filter((o) => o.index % 6);
    await measure("observer move", await Promise.all(relocate.map((o) => move(o, o.index % 6))));
  }
  const movers = guests.filter((p) => p.group === 0).slice(0, Math.min(500, target / 10));
  unchangedGroups = new Set([1, 2, 3, 4]);
  await measure("switch", [await move(movers[0]!, 5)]);
  await measure("switch", [await move(movers[0]!, 0)]);
  unchangedGroups.clear();
  await measure("switch", await Promise.all(movers.map((p, i) => move(p, i % 5 + 1))));
  await checkpoint("moved");
  await measure("switch", await Promise.all(movers.map((p) => move(p, 0))));
  await checkpoint("returned");

  const singles = guests.filter((p) => p.tabs.length === 1);
  const count = Math.min(100, target / 10);
  const reconnect = singles.slice(0, count);
  quietUntil = performance.now() + 30_000;
  for (const p of reconnect) p.tabs[0]!.socket.disconnect();
  await delay(2_000);
  await Promise.all(reconnect.map((p) => subscribe(p, 1 - p.tabs.pop()!.node, (p.group + 1) % 6)));
  await checkpoint("reconnected");

  const departures = singles.slice(count, count * 2).map((p) => {
    const start = performance.now() + 30_000;
    p.tabs.pop()!.socket.disconnect();
    return { start, accepted: start, affected: [p.group] };
  });
  quietUntil = departures[0]!.start;
  await delay(30_000);
  await measure("departure", departures);
  await checkpoint("expired");

  const stopped = performance.now();
  quietUntil = stopped + 30_000;
  const worker = nodes[1].worker;
  const exited = once(worker, "exit");
  assert.ok(worker.kill("SIGKILL"));
  await exited;
  const lost = singles.filter((p) => p.tabs[0]?.node === 1);
  for (const p of population) p.tabs = p.tabs.filter((t) => t.node === 0);
  const returning = lost.slice(0, count);
  await Promise.all(returning.map((p) => subscribe(p, 0)));
  await settle(observers, 48_000);
  await checkpoint("recovered");
  console.log({ resumed: returning.length, expired: lost.length - returning.length,
    recoveryMs: Math.ceil(performance.now() - stopped) });
  for (const [phase, times] of samples) {
    times.sort((a, b) => a - b);
    const percentile = (p: number) => Math.ceil(times[Math.ceil(times.length * p) - 1]!);
    const within = times.filter((t) => t <= 3_000).length / times.length;
    console.log({ phase, count: times.length, p50: percentile(.5), p95: percentile(.95),
      p99: percentile(.99), max: percentile(1), within });
    if (within < .95) process.exitCode = 1;
  }
}

try {
  await run();
} finally {
  for (const person of population) for (const tab of person.tabs) tab.socket.disconnect();
  for (const { worker } of nodes) worker.kill();
}
