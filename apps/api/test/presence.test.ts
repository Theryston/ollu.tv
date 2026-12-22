import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { test } from "node:test";
import { setTimeout as delay } from "node:timers/promises";
import { activity, connect, guest, nextActivity, nextEvent, startApi, startApiWithTargets } from "./presence-client.js";

const brazil = { countryRoom: "BR", mode: "text" };
const localOrigin = { countries: {}, origin: { precision: "unknown" } };

test("a Guest sees themselves online in the selected Country Room and Mode", async (context) => {
  const url = await startApi(context);
  const visitor = await connect(context, url, await guest(url));
  visitor.emit("presence:select", brazil);
  assert.deepEqual(await nextActivity(visitor), { group: brazil, online: 1, ...localOrigin });
});

test("two tabs count once and both see a second Guest arrive and change groups", async (context) => {
  const url = await startApiWithTargets(context);
  const cookie = await guest(url);
  const first = await connect(context, url, cookie);
  const tab = await connect(context, url, cookie);
  const other = await connect(context, url, await guest(url));
  for (const visitor of [first, tab]) {
    visitor.emit("presence:resume", brazil);
    assert.deepEqual(await nextActivity(visitor), { group: brazil, online: 1, ...localOrigin });
  }
  other.emit("presence:select", brazil);
  const arrivals = await Promise.all([first, tab, other].map((visitor) => nextActivity(visitor)));
  for (const view of arrivals) assert.deepEqual(view, { group: brazil, online: 2, ...localOrigin });

  const usa = { countryRoom: "US", mode: "video" };
  other.emit("presence:select", usa);
  const moved = await Promise.all([first, tab, other].map((visitor) => nextActivity(visitor)));
  assert.deepEqual(moved, [
    { group: brazil, online: 1, ...localOrigin },
    { group: brazil, online: 1, ...localOrigin },
    { group: usa, online: 1, ...localOrigin },
  ]);
});

test("both APIs expire the last tab once after 30 seconds unless the Guest returns", async (context) => {
  const namespace = randomUUID();
  const a = await startApi(context, namespace);
  const b = await startApi(context, namespace);
  async function resume(url: string, cookie: string, online: number) {
    const client = await connect(context, url, cookie);
    client.emit("presence:resume", brazil);
    assert.deepEqual(await nextActivity(client), { group: brazil, online, ...localOrigin });
    return client;
  }

  const moving = await guest(a);
  const leaving = await guest(b);
  const observer = await guest(a);
  const mobile = await resume(a, moving, 1);
  const first = await resume(a, leaving, 2);
  const last = await resume(b, leaving, 2);
  const observers = [await resume(a, observer, 3), await resume(b, observer, 3)];
  const changes = observers.map((socket) => {
    const received: unknown[] = [];
    socket.on("presence:view", (view: unknown) => received.push(activity(view)));
    return received;
  });

  first.disconnect();
  mobile.disconnect();
  await delay(1_000);
  const disconnected = performance.now();
  last.disconnect();
  const departures = observers.map((socket) =>
    nextEvent(socket, "presence:view", 36_000).then(() => performance.now() - disconnected));

  await delay(26_000);
  await resume(b, moving, 3);
  for (const elapsed of await Promise.all(departures)) assert.ok(elapsed >= 30_000);

  const arrivals = observers.map((socket) => nextActivity(socket));
  await resume(a, leaving, 3);
  await Promise.all(arrivals);
  for (const received of changes) assert.deepEqual(received, [
    { group: brazil, online: 2, ...localOrigin },
    { group: brazil, online: 3, ...localOrigin },
  ]);
});
