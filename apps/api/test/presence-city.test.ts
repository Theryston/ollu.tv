import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { test, type TestContext } from "node:test";
import { presenceCityLimit, presenceViewSchema } from "@ollu/contracts";
import type { Socket } from "socket.io-client";
import { PresenceRepository } from "../src/modules/presence/presence.repository.js";
import { player, workers } from "./match-client.js";
import { connect, guest, nextEvent, startApi, startApiInstance } from "./presence-client.js";

const video = { countryRoom: "BR", mode: "video" } as const;
const voice = { countryRoom: "BR", mode: "voice" };

function location(city: string, latitude: string, longitude: string) {
  return {
    "CF-IPCountry": "BR", "CF-IPCity": city, "CF-IPLatitude": latitude, "CF-IPLongitude": longitude,
  };
}

async function view(socket: Socket) {
  return presenceViewSchema.parse(await nextEvent(socket));
}

function useTrustedIngress(context: TestContext) {
  const original = process.env;
  process.env = {
    ...original, NODE_ENV: "test", CLOUDFLARE_TRUSTED_PROXIES: "127.0.0.1",
    LOCAL_TEST_ORIGINS: "false", LOCAL_GEOJS: "false", IPINFO_TOKEN: "",
  };
  context.after(() => { process.env = original; });
}

test("city totals follow a single Guest across networks, tabs and API instances", async (context) => {
  useTrustedIngress(context);
  const namespace = randomUUID();
  const first = await startApi(context, namespace);
  const second = await startApi(context, namespace);
  const cookie = await guest(first);
  const page = await connect(context, first, cookie, location("Salvador", "-12.9712", "-38.5123"));
  const salvador = { city: "Salvador", country: "BR", latitude: -13, longitude: -38.5, count: 1 };
  const recife = { city: "Recife", country: "BR", latitude: -8.1, longitude: -34.9, count: 1 };
  page.emit("presence:resume", video);
  const initial = await view(page);
  assert.deepEqual(initial.cities, [salvador]);
  assert.deepEqual(initial.origin, {
    precision: "city", country: "BR", city: "Salvador", latitude: -12.97, longitude: -38.51,
  });

  const peer = await connect(context, second, await guest(second), location("SALVADOR", "-12.88", "-38.39"));
  const joined = Promise.all([page, peer].map(view));
  peer.emit("presence:resume", video);
  for (const snapshot of await joined) {
    assert.equal(snapshot.online, 2);
    assert.deepEqual(snapshot.countries, { BR: 2 });
    assert.deepEqual(snapshot.cities, [{ ...salvador, count: 2 }]);
  }

  const tab = await connect(context, second, cookie, location("Recife", "-8.0543", "-34.8811"));
  const refreshed = Promise.all([view(page), view(tab), view(peer)]);
  tab.emit("presence:resume", video);
  const [oldTab, newTab, observer] = await refreshed;
  for (const snapshot of [oldTab, newTab, observer]) {
    assert.equal(snapshot.online, 2);
    assert.deepEqual(snapshot.countries, { BR: 2 });
    assert.deepEqual(snapshot.cities, [recife, salvador]);
  }
  assert.equal(oldTab.origin.precision === "city" && oldTab.origin.city, "Recife");
  assert.equal(newTab.origin.precision === "city" && newTab.origin.city, "Recife");
  assert.equal(observer.origin.precision === "city" && observer.origin.city, "SALVADOR");

  const moved = Promise.all([view(page), view(tab), view(peer)]);
  page.emit("presence:select", voice);
  const [current, synced, remaining] = await moved;
  for (const snapshot of [current, synced]) {
    assert.deepEqual(snapshot.group, voice);
    assert.deepEqual(snapshot.cities, [recife]);
    assert.deepEqual(snapshot.countries, { BR: 1 });
  }
  assert.deepEqual(remaining.group, video);
  assert.deepEqual(remaining.cities, [salvador]);
  assert.equal(remaining.online, 1);

  const countryOnly = await connect(context, second, cookie, { "CF-IPCountry": "BR" });
  const downgraded = Promise.all([page, tab, countryOnly].map(view));
  countryOnly.emit("presence:resume", voice);
  for (const snapshot of await downgraded) {
    assert.deepEqual(snapshot.origin, { precision: "country", country: "BR" });
    assert.deepEqual(snapshot.cities, []);
    assert.deepEqual(snapshot.countries, { BR: 1 });
  }
});

test("cities with the same name in different regions keep separate markers", async (context) => {
  useTrustedIngress(context);
  const url = await startApi(context);
  const first = await connect(context, url, await guest(url), {
    ...location("S%C3%A3o%20Carlos", "-22.02", "-47.89"), "CF-Region-Code": "sp",
  });
  const second = await connect(context, url, await guest(url), {
    ...location("S%C3%A3o%20Carlos", "-27.08", "-53.01"), "CF-Region-Code": "SC",
  });
  first.emit("presence:resume", video);
  assert.equal((await view(first)).cities[0]?.region, "SP");
  const joined = view(first);
  second.emit("presence:resume", video);
  const { countries, cities } = await joined;
  assert.deepEqual(countries, { BR: 2 });
  assert.deepEqual(cities.map(({ city, region, count }) => [city, region, count]).sort(), [
    ["São Carlos", "SC", 1], ["São Carlos", "SP", 1],
  ]);
});

test("the city limit preserves the room's destination and complete group totals", async (context) => {
  const app = await startApiInstance(context);
  const repository = app.get(PresenceRepository);
  const target = { countryRoom: "US", mode: "video" } as const;
  const observer = randomUUID();
  await repository.select({ guestId: observer, tab: randomUUID() }, "resume", target);
  async function add(country: string, city: string) {
    await repository.select({
      guestId: randomUUID(), tab: randomUUID(),
      origin: { precision: "city", country, city, latitude: 1, longitude: 1 },
    }, "resume", target);
  }

  await Promise.all(Array.from({ length: presenceCityLimit }, (_, index) => add("BR", `City ${index}`)));
  await add("US", "New York");
  await add("BR", "Salvador");
  await add("BR", "Salvador");
  const { views: [snapshot] } = await repository.snapshot([observer]);
  assert.ok(snapshot);
  const { online, countries, cities } = snapshot.summary;
  assert.equal(online, presenceCityLimit + 4);
  assert.deepEqual(countries, { BR: presenceCityLimit + 2, US: 1 });
  assert.equal(cities.length, presenceCityLimit);
  assert.equal(cities[0]?.city, "Salvador");
  assert.ok(cities.some((city) => city.city === "New York"));
});

test("only a confirmed pair keeps its public city markers beyond the preview limit", async (context) => {
  useTrustedIngress(context);
  const [first, second] = await workers(context, presenceCityLimit + 5);
  const brazil = await player(context, first, "salvador", "US", "voice");
  await Promise.all(Array.from({ length: presenceCityLimit }, async (_, index) => {
    const visitor = await connect(context, first, await guest(first), location(`City ${index}`, "1", "1"));
    await visitor.timeout(5_000).emitWithAck("presence:resume", brazil.group);
  }));
  const us = await player(context, second, "US", "BR", "voice");
  const preview = await view(us.socket);
  assert.equal(preview.cities.length, presenceCityLimit);
  assert.ok(!preview.cities.some(({ city }) => city === "Salvador"));
  assert.equal(preview.route, undefined);
  await Promise.all([brazil.start(), us.start()]);
  const [a, b] = await Promise.all([brazil.wait("connecting"), us.wait("connecting")]);
  const confirmed = view(us.socket);
  await brazil.command({ action: "acknowledge", attemptId: a.attemptId });
  await us.command({ action: "acknowledge", attemptId: b.attemptId });
  const match = await us.wait("matched");
  assert.deepEqual(match.partner, { country: "BR", city: "Salvador" });
  assert.deepEqual((await confirmed).route, {
    origin: { country: "US" },
    destination: { country: "BR", city: "Salvador", latitude: -13, longitude: -38.5 },
  });
  const visitor = await player(context, second, "US", "BR", "voice");
  assert.equal((await view(visitor.socket)).route, undefined);
  const cleared = view(us.socket);
  await us.command({ action: "leave", pairId: match.pairId });
  assert.equal((await cleared).route, undefined);
});
