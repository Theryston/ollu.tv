import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { test } from "node:test";
import { matchReplySchema } from "@ollu/contracts";
import type { Socket } from "socket.io-client";
import { connect, guest, nextActivity, nextEvent, startApi, startApiWithTargets } from "./presence-client.js";

async function command(socket: Socket, input: unknown) {
  return matchReplySchema.parse(await socket.timeout(3_000).emitWithAck("match:command", input));
}

test("the API requires age confirmation on Start in every Mode", async (context) => {
  const url = await startApiWithTargets(context);
  const cookie = await guest(url);
  const client = await connect(context, url, `${cookie}; ollu.origin=BR`);
  for (const mode of ["text", "voice", "video"]) {
    const group = { countryRoom: "BR", mode };
    client.emit("presence:select", group);
    assert.deepEqual((await nextActivity(client)).group, group);
    assert.deepEqual(await command(client, { action: "start", group, version: 0 }), {
      ok: false, reason: "age-required",
    });
  }
});

async function confirm(url: string, cookie: string) {
  const response = await fetch(new URL("/guest/confirm-age", url), {
    method: "POST",
    headers: { cookie, "content-type": "application/json" },
    body: JSON.stringify({ ageConfirmed: true }),
  });
  assert.equal(response.status, 200);
}

test("simultaneous starts on two workers share a single search at a saved empty destination", async (context) => {
  const namespace = randomUUID();
  const first = await startApiWithTargets(context, namespace);
  const second = await startApi(context, namespace);
  const cookie = `${await guest(first)}; ollu.origin=BR`;
  const group = { countryRoom: "JP", mode: "text" };
  const clients = await Promise.all([first, second].map(async (url) => {
    const client = await connect(context, url, cookie);
    client.emit("presence:resume", group);
    const view = await nextActivity(client);
    assert.deepEqual(view.group, group);
    assert.deepEqual(view.origin, { precision: "country", country: "BR" });
    assert.equal(view.online, 1);
    return client;
  }));
  await confirm(first, cookie);
  const start = { action: "start", group, version: 0 };
  const [one, two] = await Promise.all(clients.map((client) => command(client, start)));
  assert.ok(one?.ok && one.view.status === "searching");
  assert.ok(two?.ok && two.view.status === "searching");
  assert.deepEqual(one.view.group, group);
  assert.deepEqual(two.view, { ...one.view, controls: !one.view.controls });
  assert.deepEqual(await command(clients[0]!, start), one);
});

test("both tabs see a cancellation and late Start or Cancel cannot change the next search", async (context) => {
  const namespace = randomUUID();
  const first = await startApiWithTargets(context, namespace);
  const second = await startApi(context, namespace);
  const cookie = `${await guest(first)}; ollu.origin=BR`;
  await confirm(first, cookie);
  const page = await connect(context, first, cookie);
  const tab = await connect(context, second, cookie);
  const group = { countryRoom: "JP", mode: "video" };
  const idle = { status: "idle", version: 0 };
  for (const socket of [page, tab]) {
    const initial = nextEvent(socket, "match:view");
    await socket.timeout(3_000).emitWithAck("presence:resume", group);
    assert.deepEqual(await initial, idle);
  }
  const start = { action: "start", group, version: 0 };
  const watching = nextEvent(tab, "match:view");
  const firstStart = await command(page, start);
  assert.ok(firstStart.ok && firstStart.view.status === "searching");
  assert.deepEqual(await watching, { ...firstStart.view, controls: false });
  const cancel = { action: "cancel", searchId: firstStart.view.searchId };
  assert.deepEqual(await command(tab, cancel), { ok: false, reason: "not-controller" });
  const stopped = nextEvent(tab, "match:view");
  const end = await command(page, cancel);
  assert.ok(end.ok && end.view.status === "idle");
  assert.deepEqual(await stopped, end.view);
  assert.deepEqual(await command(page, start), { ok: false, reason: "stale" });
  const again = { ...start, version: end.view.version };
  const fresh = await command(page, again);
  assert.ok(fresh.ok && fresh.view.status === "searching");
  assert.notEqual(fresh.view.searchId, cancel.searchId);
  assert.deepEqual(await command(page, cancel), { ok: false, reason: "stale" });
  assert.deepEqual(await command(page, again), fresh);
});

test("a fresh estimate allows a retry while another tab cannot override the active selection", async (context) => {
  const url = await startApiWithTargets(context);
  const cookie = await guest(url);
  const group = { countryRoom: "US", mode: "voice" };
  const start = { action: "start", group, version: 0 };
  const visitor = await connect(context, url, cookie);
  await confirm(url, cookie);
  assert.deepEqual(await command(visitor, start), { ok: false, reason: "invalid-command" });
  visitor.emit("presence:resume", group);
  await nextActivity(visitor);
  assert.deepEqual(await command(visitor, { ...start, origin: "US" }), { ok: false, reason: "invalid-command" });
  assert.deepEqual(await command(visitor, start), { ok: false, reason: "unknown-origin" });
  visitor.disconnect();

  const retry = await connect(context, url, `${cookie}; ollu.origin=BR`);
  const revision: unknown = await retry.timeout(3_000).emitWithAck("presence:resume", group);
  const other = { countryRoom: "BR", mode: "video" };
  assert.deepEqual(await command(retry, { ...start, group: other }), { ok: false, reason: "selection-changed" });
  const accepted = await command(retry, start);
  assert.ok(accepted.ok && accepted.view.status === "searching");

  const tab = await connect(context, url, `${cookie}; ollu.origin=BR`);
  for (const [event, input] of [["presence:resume", { ...other, ifRevision: revision }], ["presence:select", other]] as const) {
    const [current, ack] = await Promise.all([nextActivity(tab), tab.timeout(3_000).emitWithAck(event, input)]);
    assert.equal(ack, revision);
    assert.deepEqual(current.group, group);
  }
  assert.deepEqual(await command(retry, start), accepted);
});
