import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { test, type TestContext } from "node:test";
import { presenceViewSchema } from "@ollu/contracts";
import { simulationLimit, simulationResultSchema } from "@ollu/contracts/simulation";
import { io, type Socket } from "socket.io-client";
import { player } from "./match-client.js";
import { connect, guest, nextEvent, startApi, startWorker } from "./presence-client.js";

const origin = "http://127.0.0.1:3000";
const video = { countryRoom: "US", mode: "video" };
const voice = { countryRoom: "BR", mode: "voice" };

function configure(context: TestContext, environment = "development") {
  const previous = process.env;
  process.env = {
    ...previous, NODE_ENV: environment, API_HOST: "127.0.0.1", WEB_ORIGIN: origin,
    LOCAL_GEOJS: "false", LOCAL_TEST_ORIGINS: "true",
    TRUSTED_PROXIES: "", CLOUDFLARE_TRUSTED_PROXIES: "", IPINFO_TOKEN: "",
  };
  context.after(() => { process.env = previous; });
}

function client(context: TestContext, url: string, cookie: string, simulation = true, headers: Record<string, string> = {}) {
  const socket = io(url, {
    autoConnect: false, reconnection: false, transports: ["websocket"],
    extraHeaders: { Origin: origin, Cookie: cookie, ...headers }, auth: { simulation },
  });
  context.after(() => { socket.disconnect(); });
  return socket;
}

async function view(socket: Socket) {
  return presenceViewSchema.parse(await nextEvent(socket));
}

async function simulate(socket: Socket, command: unknown) {
  return simulationResultSchema.parse(await socket.timeout(5_000).emitWithAck("dev:presence", command));
}

async function simulator(context: TestContext, url: string, cookie: string) {
  const socket = client(context, url, cookie);
  const ready = nextEvent(socket, "dev:ready");
  socket.connect();
  await ready;
  socket.emit("presence:resume", video);
  return { socket, initial: await view(socket) };
}

test("only queued reciprocal visitors in the same Mode acknowledge a real Guest", async (context) => {
  configure(context);
  const namespace = randomUUID();
  const first = await startApi(context, namespace);
  const second = await startApi(context, namespace);
  const { socket } = await simulator(context, first, await guest(first));
  const tester = await player(context, second, "salvador", "US", "voice");
  const add = { action: "add", group: voice, locations: ["new-york"] };
  assert.deepEqual(await simulate(socket, { ...add, availability: "online" }), { ok: true, count: 1 });
  const queue = { ...add, availability: "queued" };
  assert.equal((await simulate(socket, { ...queue, group: { ...voice, mode: "text" } })).ok, true);
  assert.equal((await simulate(socket, { ...queue, group: { ...voice, countryRoom: "US" } })).ok, true);
  await tester.start();
  await tester.wait("searching");
  await new Promise((resolve) => setTimeout(resolve, 400));
  assert.equal(tester.views.at(-1)?.status, "searching");

  assert.deepEqual(await simulate(socket, { ...queue, locations: ["miami"] }), { ok: true, count: 4 });
  const { attemptId } = await tester.wait("connecting");
  await tester.command({ action: "acknowledge", attemptId });
  const match = await tester.wait("matched");
  assert.deepEqual(match.partner, { country: "US", city: "Miami", simulated: true });
  assert.ok(!("conversationId" in match));
});

test("two compatible simulations remain available to two independent testing Guests", async (context) => {
  configure(context);
  const url = await startApi(context);
  const { socket } = await simulator(context, url, await guest(url));
  const add = { action: "add", availability: "queued", group: voice, locations: ["rio", "BR"] };
  assert.deepEqual(await simulate(socket, add), { ok: true, count: 2 });
  const testers = await Promise.all(["manaus", "recife"].map((city) => player(context, url, city, "BR", "voice")));
  const partners = await Promise.all(testers.map(async (tester) => {
    await tester.start();
    const { attemptId } = await tester.wait("connecting");
    await tester.command({ action: "acknowledge", attemptId });
    return (await tester.wait("matched")).partner;
  }));
  assert.deepEqual(new Set(partners), new Set([
    { country: "BR", simulated: true }, { country: "BR", city: "Rio de Janeiro", simulated: true },
  ]));
});

test("Next keeps a simulated identity recent and prefers a newcomer before the 15-second repeat", async (context) => {
  configure(context);
  const namespace = randomUUID();
  const owner = await startApi(context, namespace);
  const { socket } = await simulator(context, owner, await guest(owner));
  const tester = await player(context, await startApi(context, namespace), "BR", "US", "voice");
  const add = { action: "add", availability: "queued", group: voice, locations: ["austin"] };
  const meet = async (after: number, timeout?: number) => {
    const { attemptId } = await tester.wait("connecting", after, timeout);
    await tester.command({ action: "acknowledge", attemptId });
    return tester.wait("matched", after);
  };
  await simulate(socket, add);
  await tester.start();
  const first = await meet(0);
  assert.equal(first.partner.city, "Austin");
  await tester.command({ action: "next", pairId: first.pairId });
  await tester.wait("waiting-for-new", first.version);
  await simulate(socket, { ...add, locations: ["seattle"] });
  const second = await meet(first.version);
  assert.equal(second.partner.city, "Seattle");

  const start = Date.now();
  await tester.command({ action: "next", pairId: second.pairId });
  await tester.wait("waiting-for-new", second.version);
  const repeat = await meet(second.version, 18_000);
  assert.ok(Date.now() - start >= 15_000);
  assert.deepEqual(repeat.partner, first.partner);
  assert.notEqual(repeat.pairId, first.pairId);
});

test("a stopped simulator worker releases its partner and removes all its visitors from the map", async (context) => {
  configure(context);
  const namespace = randomUUID();
  const { url, worker } = await startWorker(context, namespace);
  const { socket } = await simulator(context, url, await guest(url));
  const add = { action: "add", group: voice, locations: ["miami", "new-york"] };
  await simulate(socket, { ...add, availability: "queued" });
  await simulate(socket, { ...add, availability: "online" });
  const tester = await player(context, await startApi(context, namespace), "BR", "US", "voice");
  assert.equal((await view(tester.socket)).online, 5);
  await tester.start();
  const { attemptId } = await tester.wait("connecting");
  await tester.command({ action: "acknowledge", attemptId });
  const match = await tester.wait("matched");
  const removed = nextEvent(tester.socket, "presence:countries", 16_000);
  worker.kill("SIGKILL");
  const [departure, countries] = await Promise.all([tester.wait("departed", match.version, 16_000), removed]);
  assert.equal(departure.pairId, match.pairId);
  assert.deepEqual(countries, ["BR"]);
});

test("clearing a simulated reservation restores the original search and rejects a late reply", async (context) => {
  configure(context);
  const url = await startApi(context);
  const { socket } = await simulator(context, url, await guest(url));
  const tester = await player(context, url, "BR", "US", "voice");
  const add = { action: "add", availability: "queued", group: voice, locations: ["chicago"] };
  await tester.start();
  const original = await tester.wait("searching");
  await simulate(socket, add);
  const reservation = await tester.wait("connecting");
  assert.deepEqual(await simulate(socket, { action: "clear" }), { ok: true, count: 0 });
  const restored = await tester.wait("searching", reservation.version);
  assert.deepEqual(restored, { ...original, version: restored.version });
  assert.deepEqual(await tester.command({ action: "acknowledge", attemptId: reservation.attemptId }),
    { ok: false, reason: "stale" });

  await simulate(socket, add);
  const { attemptId } = await tester.wait("connecting", restored.version);
  await tester.command({ action: "acknowledge", attemptId });
  const pair = await tester.wait("matched");
  socket.disconnect();
  assert.equal((await tester.wait("departed")).pairId, pair.pairId);
});

test("simulating an origin preserves the Guest, room and selection across tabs and restores the estimate", async (context) => {
  configure(context);
  const namespace = randomUUID();
  const first = await startApi(context, namespace);
  const second = await startApi(context, namespace);
  const cookie = `${await guest(first)}; ollu.origin=salvador`;
  const { socket, initial } = await simulator(context, first, cookie);
  const tab = await connect(context, second, cookie);
  tab.emit("presence:resume", video);
  assert.deepEqual(await view(tab), initial);
  assert.equal(initial.origin.precision === "city" && initial.origin.city, "Salvador");

  for (const [location, country, city] of [
    ["new-york", "US", "New York"], ["PT", "PT", undefined], ["auto", "BR", "Salvador"],
  ] as const) {
    const updated = Promise.all([view(socket), view(tab)]);
    assert.deepEqual(await simulate(socket, { action: "origin", location }), { ok: true, count: 0 });
    const [page, other] = await updated;
    for (const current of [page, other]) {
      assert.deepEqual(current.group, video);
      assert.equal(current.revision, initial.revision);
      assert.equal(current.online, 1);
      assert.deepEqual(current.countries, { [country]: 1 });
      assert.deepEqual(current.cities.map((item) => item.city), country === "US" ? [city] : []);
      if (city) assert.equal(current.origin.precision === "city" && current.origin.city, city);
      else assert.deepEqual(current.origin, { precision: "country", country });
    }
    if (location === "auto") assert.deepEqual(page, initial);
  }

  const changed = view(tab);
  await simulate(socket, { action: "origin", location: "PT" });
  assert.deepEqual((await changed).countries, { PT: 1 });
  const restored = view(tab);
  socket.disconnect();
  assert.deepEqual(await restored, initial);
});

test("simulated visitors stay in their groups across APIs until cleared or their owner disconnects", async (context) => {
  configure(context);
  const namespace = randomUUID();
  const first = await startApi(context, namespace);
  const second = await startApi(context, namespace);
  const { socket } = await simulator(context, first, await guest(first));
  const observer = await connect(context, second, await guest(second));
  observer.emit("presence:resume", video);
  assert.equal((await view(observer)).online, 2);
  const added = view(observer);
  const add = { action: "add", group: video, locations: ["recife", "recife", "miami"] };
  assert.deepEqual(await simulate(socket, add), { ok: true, count: 3 });
  const shared = await added;
  assert.equal(shared.online, 5);
  assert.deepEqual(shared.countries, { BR: 2, US: 1 });
  assert.deepEqual(shared.cities.map(({ city, count }) => [city, count]), [["Recife", 2], ["Miami", 1]]);

  const moved = Promise.all([view(socket), view(observer)]);
  socket.emit("presence:select", voice);
  const [owner, remaining] = await moved;
  assert.equal(owner.online, 1);
  assert.equal(remaining.online, 4);
  assert.deepEqual(remaining.cities, shared.cities);
  const joined = view(socket);
  assert.deepEqual(await simulate(socket, { ...add, group: voice, locations: ["PT"] }), { ok: true, count: 4 });
  assert.deepEqual((await joined).countries, { PT: 1 });
  const cleared = Promise.all([view(socket), view(observer)]);
  assert.deepEqual(await simulate(socket, { action: "clear" }), { ok: true, count: 0 });
  for (const group of await cleared) {
    assert.equal(group.online, 1);
    assert.deepEqual(group.countries, {});
  }
  const last = view(observer);
  assert.deepEqual(await simulate(socket, add), { ok: true, count: 3 });
  assert.equal((await last).online, 4);
  const cleaned = view(observer);
  socket.disconnect();
  assert.equal((await cleaned).online, 1);
});

test("the last departure removes the target across APIs without overriding the current choice", async (context) => {
  configure(context);
  const namespace = randomUUID();
  const first = await startApi(context, namespace);
  const second = await startApi(context, namespace);
  const { socket } = await simulator(context, first, await guest(first));
  const observer = client(context, second, await guest(second), false);
  const empty = nextEvent(observer, "presence:countries");
  observer.connect();
  assert.deepEqual(await empty, []);

  const offered = nextEvent(observer, "presence:countries");
  const add = { action: "add", group: voice, locations: ["tokyo", "lisboa", "PT"] };
  assert.deepEqual(await simulate(socket, add), { ok: true, count: 3 });
  assert.deepEqual(await offered, ["JP", "PT"]);
  const target = { countryRoom: "JP", mode: "text" };
  observer.emit("presence:select", target);
  const selected = await view(observer);
  assert.deepEqual(selected.group, target);
  assert.equal(selected.online, 1);
  const removed = nextEvent(observer, "presence:countries");
  assert.deepEqual(await simulate(socket, { action: "clear" }), { ok: true, count: 0 });
  assert.deepEqual(await removed, []);
  const retained = view(observer);
  const rejected = await observer.timeout(5_000).emitWithAck("presence:select", { ...target, countryRoom: "PT" });
  assert.equal(rejected, selected.revision);
  assert.deepEqual(await retained, selected);
  const modeOnly = { ...target, mode: "voice" };
  observer.emit("presence:select", modeOnly);
  assert.deepEqual((await view(observer)).group, modeOnly);
});

test("invalid locations and excess visitors are rejected without partial additions", async (context) => {
  configure(context);
  const url = await startApi(context);
  const { socket } = await simulator(context, url, await guest(url));
  const add = { action: "add", group: video, locations: ["salvador"] };
  const joined = view(socket);
  assert.deepEqual(await simulate(socket, add), { ok: true, count: 1 });
  const before = await joined;
  for (const command of [
    { action: "origin", location: "ZZ" },
    { ...add, availability: "queued", locations: ["salvador", "unknown"] },
    { ...add, availability: "queued", simulated: true },
    { ...add, availability: "other" },
    { ...add, locations: ["salvador", "missing-city"] },
    { ...add, locations: Array(simulationLimit).fill("salvador") },
    { ...add, locations: Array(simulationLimit + 1).fill("salvador") },
  ]) {
    assert.deepEqual(await simulate(socket, command), { ok: false, count: 1 });
  }
  socket.emit("presence:resume", video);
  assert.deepEqual(await view(socket), before);
});

for (const [scenario, environment, optIn, headers] of [
  ["production with explicit opt-in", "production", true, {}],
  ["development without opt-in", "development", false, {}],
  ["proxied development", "development", true, { "X-Forwarded-For": "192.0.2.30" }],
] as const) {
  test(`simulation stays unavailable in ${scenario}`, async (context) => {
    configure(context, environment);
    const url = await startApi(context);
    const cookie = `${await guest(url)}; ollu.origin=salvador; simulation=true`;
    const socket = client(context, url, cookie, optIn, headers);
    const ready = context.mock.fn();
    socket.on("dev:ready", ready);
    socket.connect();
    socket.emit("presence:resume", video);
    const before = await view(socket);
    if (environment === "production") assert.deepEqual(before.origin, { precision: "unknown" });
    const add = { action: "add", availability: "queued", group: video, locations: ["salvador"] };
    await assert.rejects(socket.timeout(400).emitWithAck("dev:presence", add), /timed out/);
    const start = { action: "start", group: video, version: 0, simulated: true };
    assert.deepEqual(await socket.timeout(3_000).emitWithAck("match:command", start),
      { ok: false, reason: "invalid-command" });
    assert.equal(ready.mock.callCount(), 0);
    socket.emit("presence:resume", video);
    assert.deepEqual(await view(socket), before);
  });
}
