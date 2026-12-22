import assert from "node:assert/strict";
import { fork } from "node:child_process";
import { randomUUID } from "node:crypto";
import { once } from "node:events";
import { describe, test, type TestContext } from "node:test";
import { setTimeout as delay } from "node:timers/promises";
import { presenceViewSchema } from "@ollu/contracts";
import { connect, guest, nextEvent, startApi } from "./presence-client.js";

async function startWorker(context: TestContext, namespace: string) {
  const worker = fork(new URL("./presence-worker.ts", import.meta.url), {
    env: { ...process.env, PRESENCE_NAMESPACE: namespace, NODE_ENV: "test", LOCAL_TEST_ORIGINS: "true" },
  });
  context.after(() => { worker.kill(); });
  const [url] = await once(worker, "message", { signal: AbortSignal.timeout(15_000) });
  assert.ok(typeof url === "string");
  return { url, worker };
}

describe("presence recovery", { concurrency: true }, () => {
  test("the first choice on an idle site cannot target a Guest past the grace period", async (context) => {
    const { url } = await startWorker(context, randomUUID());
    const leaving = await connect(context, url, `${await guest(url)}; ollu.origin=PT`);
    const group = { countryRoom: "PT", mode: "text" };
    leaving.emit("presence:resume", group);
    assert.deepEqual(presenceViewSchema.parse(await nextEvent(leaving)).countries, { PT: 1 });
    leaving.disconnect();
    await delay(31_000);
    const arriving = await connect(context, url, `${await guest(url)}; ollu.origin=JP`);
    arriving.emit("presence:select", group);
    const view = presenceViewSchema.parse(await nextEvent(arriving));
    assert.deepEqual(view.group, { ...group, countryRoom: "JP" });
    assert.deepEqual(view.countries, { JP: 1 });
  });

  test("an expired membership cannot override a new choice on an idle site", async (context) => {
    const { url } = await startWorker(context, randomUUID());
    const cookie = await guest(url);
    const first = await connect(context, url, cookie);
    first.emit("presence:select", { countryRoom: "BR", mode: "text" });
    const previous = presenceViewSchema.parse(await nextEvent(first));
    first.disconnect();

    await delay(31_000);
    const returning = await connect(context, url, cookie);
    const group = { countryRoom: "US", mode: "voice" };
    returning.emit("presence:resume", group);
    const view = presenceViewSchema.parse(await nextEvent(returning));
    assert.deepEqual(view.group, group);
    assert.equal(view.online, 1);

    const offline = await connect(context, url, cookie);
    offline.emit("presence:resume", { countryRoom: "BR", mode: "video", ifRevision: previous.revision });
    assert.deepEqual(await nextEvent(offline), view);
  });

  test("after a process stops, only a Guest who never returns expires", async (context) => {
    const namespace = randomUUID();
    const { url, worker } = await startWorker(context, namespace);
    const peer = await startApi(context, namespace);
    const group = { countryRoom: "US", mode: "video" };
    async function resume(server: string, cookie: string, online: number) {
      const client = await connect(context, server, cookie);
      client.emit("presence:resume", group);
      const view = presenceViewSchema.parse(await nextEvent(client));
      assert.equal(view.online, online);
      assert.deepEqual(view.group, group);
      assert.deepEqual(view.countries, online === 3 ? { PT: 1 } : {});
      return client;
    }

    const connected = await guest(url);
    const returning = await guest(url);
    await resume(url, connected, 1);
    await resume(url, returning, 2);
    const abroad = await connect(context, url, `${await guest(url)}; ollu.origin=PT`);
    abroad.emit("presence:resume", group);
    const own = presenceViewSchema.parse(await nextEvent(abroad));
    assert.equal(own.online, 1);
    assert.deepEqual(own.countries, { PT: 1 });
    const observer = await resume(peer, connected, 3);

    const stopped = performance.now();
    const exited = once(worker, "exit");
    assert.ok(worker.kill("SIGKILL"));
    await exited;
    const departure = nextEvent(observer, "presence:view", 46_000);
    const countries = nextEvent(observer, "presence:countries", 46_000);
    const resumed = await resume(peer, returning, 3);
    const remaining = await Promise.all([departure, nextEvent(resumed, "presence:view", 46_000)]);
    assert.ok(performance.now() - stopped >= 30_000);
    assert.deepEqual(await countries, []);
    for (const message of remaining) {
      const view = presenceViewSchema.parse(message);
      assert.equal(view.online, 2);
      assert.deepEqual(view.countries, {});
    }
  });
});
