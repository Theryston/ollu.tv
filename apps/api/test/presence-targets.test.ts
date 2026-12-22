import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { test } from "node:test";
import { presenceViewSchema } from "@ollu/contracts";
import type { Socket } from "socket.io-client";
import { connect, guest, nextEvent, startApi } from "./presence-client.js";

const brazil = { countryRoom: "BR", mode: "video" };
const usa = { countryRoom: "US", mode: "video" };

async function view(socket: Socket) {
  return presenceViewSchema.parse(await nextEvent(socket));
}

test("visitors targeting each other's countries see each other across API instances", async (context) => {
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
