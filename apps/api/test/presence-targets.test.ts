import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { test, type TestContext } from "node:test";
import { availableCountriesSchema, presenceViewSchema } from "@ollu/contracts";
import type { Socket } from "socket.io-client";
import { connect, guest, nextEvent, startApi } from "./presence-client.js";

const brazil = { countryRoom: "BR", mode: "video" };
const usa = { countryRoom: "US", mode: "video" };

async function view(socket: Socket) {
  return presenceViewSchema.parse(await nextEvent(socket));
}

async function setup(context: TestContext) {
  const previous = process.env;
  process.env = {
    ...previous, NODE_ENV: "test", LOCAL_TEST_ORIGINS: "true", LOCAL_GEOJS: "false",
    TRUSTED_PROXIES: "", CLOUDFLARE_TRUSTED_PROXIES: "", IPINFO_TOKEN: "",
  };
  context.after(() => { process.env = previous; });
  const namespace = randomUUID();
  const first = await startApi(context, namespace);
  const second = await startApi(context, namespace);
  async function visit(server: string, location: string) {
    return connect(context, server, `${await guest(server)}; ollu.origin=${location}`);
  }
  return { first, second, visit };
}

test("the discovery contract accepts only sorted, unique codes without metadata", () => {
  assert.deepEqual(availableCountriesSchema.parse([]), []);
  assert.deepEqual(availableCountriesSchema.parse(["AO", "BR", "PT"]), ["AO", "BR", "PT"]);
  for (const invalid of [["AO", "AO"], ["PT", "BR"], ["ZZ"], ["pt"], [{ country: "BR", count: 1 }]]) {
    assert.equal(availableCountriesSchema.safeParse(invalid).success, false);
  }
});

test("discovery lists origins across modes, while a preview requires the reciprocal route", async (context) => {
  const { first, second, visit } = await setup(context);
  const pt = { countryRoom: "PT", mode: "text" };
  const jp = { countryRoom: "JP", mode: "text" };
  const lisbon = await visit(first, "lisboa");
  const updates: string[][] = [];
  lisbon.on("presence:countries", (data: unknown) => updates.push(availableCountriesSchema.parse(data)));
  lisbon.emit("presence:select", { ...pt, countryRoom: "AQ" });
  assert.deepEqual((await view(lisbon)).group, pt);
  assert.deepEqual(updates.at(-1), ["PT"]);

  const tokyo = await visit(second, "tokyo");
  const arrival = nextEvent(lisbon, "presence:countries");
  tokyo.emit("presence:select", { ...pt, mode: "voice" });
  assert.deepEqual((await view(tokyo)).group, { ...pt, mode: "voice" });
  assert.deepEqual(await arrival, ["JP", "PT"]);
  const newYork = await visit(second, "new-york");
  const third = nextEvent(lisbon, "presence:countries");
  newYork.emit("presence:select", pt);
  assert.deepEqual((await view(newYork)).group, pt);
  assert.deepEqual(await third, ["JP", "PT", "US"]);

  lisbon.emit("presence:select", jp);
  const empty = await view(lisbon);
  assert.deepEqual(empty.group, jp);
  assert.equal(empty.online, 1);
  assert.deepEqual(empty.cities, []);
  const both = Promise.all([view(lisbon), view(tokyo)]);
  tokyo.emit("presence:select", pt);
  const [west, east] = await both;
  for (const snapshot of [west, east]) {
    assert.deepEqual(snapshot.countries, { PT: 1, JP: 1 });
    assert.equal(snapshot.online, 2);
  }
  assert.deepEqual(west.cities.map(({ city }) => city), ["Tokyo"]);
  assert.deepEqual(east.cities.map(({ city }) => city), ["Lisboa"]);
  assert.deepEqual(updates.filter((codes) => codes.length > 0), [["PT"], ["JP", "PT"], ["JP", "PT", "US"]]);
});

test("a first selection uses the default if empty and an offline edit keeps the last accepted revision", async (context) => {
  const { first, second } = await setup(context);
  const cookie = await guest(first);
  const page = await connect(context, first, cookie);
  const target = { countryRoom: "GB", mode: "video" };
  page.emit("presence:select", target);
  const fallback = await view(page);
  assert.deepEqual(fallback.group, brazil);
  const offline = await connect(context, second, cookie);
  const unchanged = view(offline);
  const result = await offline.timeout(5_000).emitWithAck("presence:resume", {
    ...target, ifRevision: fallback.revision,
  });
  assert.equal(result, fallback.revision);
  assert.deepEqual(await unchanged, fallback);
});

test("an offline edit cannot select the Guest's own departed origin on a new network", async (context) => {
  const { first, second } = await setup(context);
  const cookie = await guest(first);
  const page = await connect(context, first, `${cookie}; ollu.origin=PT`);
  page.emit("presence:resume", brazil);
  const initial = await view(page);
  const moving = await connect(context, second, `${cookie}; ollu.origin=JP`);
  const updated = Promise.all([view(page), view(moving)]);
  moving.emit("presence:resume", { ...brazil, countryRoom: "PT", ifRevision: initial.revision });
  for (const current of await updated) {
    assert.deepEqual(current.group, brazil);
    assert.equal(current.revision, initial.revision);
    assert.deepEqual(current.countries, { JP: 1 });
  }
});

test("visitors targeting each other's countries see each other across API instances", async (context) => {
  const { first, second, visit } = await setup(context);
  const ny = await visit(first, "new-york");
  const ba = await visit(second, "salvador");
  ny.emit("presence:resume", brazil);
  assert.equal((await view(ny)).online, 1);
  const arrival = Promise.all([view(ba), view(ny)]);
  ba.emit("presence:resume", usa);
  const [salvador, newYork] = await arrival;
  assert.deepEqual(salvador.cities.map(({ city }) => city), ["New York"]);
  assert.deepEqual(newYork.cities.map(({ city }) => city), ["Salvador"]);
  for (const snapshot of [salvador, newYork]) {
    assert.equal(snapshot.online, 2);
    assert.deepEqual(snapshot.countries, { US: 1, BR: 1 });
  }

  const separated = Promise.all([view(ba), view(ny)]);
  ba.emit("presence:select", brazil);
  const [domestic, abroad] = await separated;
  assert.deepEqual(domestic.countries, { BR: 1 });
  assert.deepEqual(abroad.countries, { US: 1 });
  assert.deepEqual(abroad.cities, []);
  assert.equal(abroad.online, 1);

  const rio = await visit(first, "rio");
  const local = Promise.all([view(ba), view(rio)]);
  rio.emit("presence:resume", brazil);
  for (const snapshot of await local) {
    assert.equal(snapshot.online, 2);
    assert.deepEqual(snapshot.countries, { BR: 2 });
    assert.deepEqual(snapshot.cities.map(({ city }) => city), ["Rio de Janeiro", "Salvador"]);
  }

  const split = Promise.all([view(ba), view(rio)]);
  ba.emit("presence:select", { ...usa, mode: "voice" });
  for (const snapshot of await split) assert.equal(snapshot.online, 1);
  const rejoined = Promise.all([view(ba), view(ny)]);
  ny.emit("presence:select", { ...brazil, mode: "voice" });
  for (const snapshot of await rejoined) assert.equal(snapshot.online, 2);
});
