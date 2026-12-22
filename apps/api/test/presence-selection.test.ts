import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { test } from "node:test";
import { presenceRevisionSchema, presenceViewSchema } from "@ollu/contracts";
import { connect, guest, nextActivity, nextEvent, startApi, startApiWithTargets } from "./presence-client.js";

const brazil = { countryRoom: "BR", mode: "text" };
const video = { countryRoom: "US", mode: "video" };
const local = { countries: {}, origin: { precision: "unknown" } };

test("a Guest moves once across instances and all tabs follow the accepted group", async (context) => {
  const namespace = randomUUID();
  const first = await startApiWithTargets(context, namespace);
  const second = await startApi(context, namespace);
  const cookie = await guest(first);
  const page = await connect(context, first, cookie);
  const tab = await connect(context, second, cookie);
  const from = await connect(context, second, await guest(second));
  const to = await connect(context, first, await guest(first));
  const alone = { group: brazil, online: 1, ...local };
  const waiting = { group: video, online: 1, ...local };
  from.emit("presence:resume", brazil);
  to.emit("presence:resume", video);
  assert.deepEqual(await Promise.all([nextActivity(from), nextActivity(to)]), [alone, waiting]);
  const arrivals = Promise.all([page, tab, from].map((client) => nextActivity(client)));
  for (const client of [page, tab]) client.emit("presence:resume", brazil);
  for (const view of await arrivals) assert.deepEqual(view, { ...alone, online: 2 });

  const moved = Promise.all([page, tab, from, to].map((client) => nextActivity(client)));
  page.emit("presence:select", video);
  const arrived = { group: video, online: 2, ...local };
  assert.deepEqual(await moved, [
    arrived, arrived, alone, { ...waiting, online: 2 },
  ]);
});

test("a stale reconnect cannot undo a newer choice even after returning to the same room", async (context) => {
  const url = await startApiWithTargets(context);
  const cookie = await guest(url);
  const page = await connect(context, url, cookie);
  page.emit("presence:resume", brazil);
  const initial = presenceViewSchema.parse(await nextEvent(page));
  const moved = presenceRevisionSchema.parse(await page.timeout(5_000).emitWithAck("presence:select", video));
  const revision = presenceRevisionSchema.parse(await page.timeout(5_000).emitWithAck("presence:select", brazil));
  assert.ok(initial.revision < moved && moved < revision);
  const tab = await connect(context, url, cookie);
  tab.emit("presence:resume", { ...video, ifRevision: initial.revision });
  assert.deepEqual(await nextEvent(tab), { group: brazil, online: 1, ...local, revision, cities: [] });
  const stale = await connect(context, url, cookie);
  stale.emit("presence:resume", video);
  assert.deepEqual(await nextEvent(stale), { group: brazil, online: 1, ...local, revision, cities: [] });

  const offline = await connect(context, url, cookie);
  offline.emit("presence:resume", { ...video, ifRevision: revision });
  const accepted = presenceViewSchema.parse(await nextEvent(offline));
  assert.deepEqual(accepted.group, video);
  assert.ok(accepted.revision > revision);
});

test("concurrent choices converge on the last accepted pair and invalid edits leave it intact", async (context) => {
  const namespace = randomUUID();
  const first = await startApiWithTargets(context, namespace);
  const second = await startApi(context, namespace);
  const cookie = await guest(first);
  const page = await connect(context, first, cookie);
  const tab = await connect(context, second, cookie);
  for (const client of [page, tab]) {
    client.emit("presence:resume", brazil);
    await nextEvent(client);
  }

  const voice = { countryRoom: "BR", mode: "voice" };
  const views = [page, tab].map((client) => {
    const first = nextEvent(client);
    return async (revision: number) => {
      const view = presenceViewSchema.parse(await first);
      return view.revision < revision ? nextEvent(client) : view;
    };
  });
  const accepted = await Promise.all([
    page.timeout(5_000).emitWithAck("presence:select", voice),
    tab.timeout(5_000).emitWithAck("presence:select", video),
  ]);
  const [one, two] = accepted.map((value: unknown) => presenceRevisionSchema.parse(value));
  assert.ok(one && two && one !== two);
  const group = one > two ? voice : video;
  const revision = Math.max(one, two);
  const final = { group, online: 1, ...local, revision, cities: [] };
  assert.deepEqual(await Promise.all(views.map((read) => read(revision))), [final, final]);

  for (const invalid of [
    { ...voice, countryRoom: "ZZ" }, { ...video, mode: "audio" }, { ...brazil, id: "fake" },
  ]) {
    tab.emit("presence:select", invalid);
    assert.deepEqual(await nextEvent(tab, "presence:error"), { reason: "invalid-selection" });
  }
  tab.emit("presence:resume", { ...brazil, ifRevision: -1 });
  assert.deepEqual(await nextEvent(tab, "presence:error"), { reason: "invalid-selection" });
  const reloaded = await connect(context, first, cookie);
  reloaded.emit("presence:resume", brazil);
  assert.deepEqual(await nextEvent(reloaded), final);
});
