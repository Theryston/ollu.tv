import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { test, type TestContext } from "node:test";
import { setTimeout as delay } from "node:timers/promises";
import { matchedPair, openTab, player, workers } from "./match-client.js";
import { guest, startApi } from "./presence-client.js";

function configure(context: TestContext, settings: NodeJS.ProcessEnv) {
  const previous = process.env;
  process.env = { ...previous, TRUSTED_PROXIES: "127.0.0.1", ...settings };
  context.after(() => { process.env = previous; });
}

test("only new Guest Identities share a temporary per-IP budget across workers", async (context) => {
  configure(context, { GUEST_LIMIT: "2", GUEST_WINDOW_SECONDS: "2" });
  const namespace = randomUUID();
  const first = await startApi(context, namespace);
  const second = await startApi(context, namespace);
  const cookie = await guest(first);
  const open = (url: string, headers: Record<string, string> = {}) =>
    fetch(new URL("/guest/session", url), { method: "POST", headers });
  const responses = await Promise.all([open(second), open(first)]);
  assert.deepEqual(responses.map((response) => response.status).sort(), [200, 429]);
  const rejected = responses.find((response) => response.status === 429)!;
  assert.equal(rejected.headers.get("set-cookie"), null);
  const seconds = Number(rejected.headers.get("retry-after"));
  assert.ok(seconds > 0 && seconds <= 2);
  assert.deepEqual(await rejected.json(), { reason: "rate-limited", retryAfterSeconds: seconds });
  assert.equal((await open(second, { cookie })).status, 200);
  assert.equal((await open(second, { cookie: "ollu.guest=invalid" })).status, 403);
  assert.equal((await open(second, { "x-forwarded-for": "192.0.2.1" })).status, 200);
  await delay(seconds * 1_000);
  await guest(second);
});

test("Search starts share a window across workers without charging retries or reconnection", async (context) => {
  configure(context, { SEARCH_LIMIT: "1", SEARCH_WINDOW_SECONDS: "2", GUEST_LIMIT: "4" });
  const [first, second] = await workers(context);
  const a = await player(context, first, "BR", "US");
  const b = await player(context, second, "BR", "US");
  const active = await a.start();
  assert.ok(active.ok && active.resumeId);
  assert.deepEqual(await a.start(), active);
  const rejected = await b.start();
  assert.ok(!rejected.ok && rejected.reason === "rate-limited");
  assert.ok(rejected.retryAfterSeconds > 0 && rejected.retryAfterSeconds <= 2);
  a.socket.disconnect();
  const replacement = await openTab(context, second, a.cookie, a.group);
  const resumed = await replacement.command({ action: "resume", resumeId: active.resumeId });
  assert.ok(resumed.ok && resumed.view.status === "searching");
  await delay(rejected.retryAfterSeconds * 1_000);
  assert.ok((await b.start()).ok);
});

test("a rejected Next leaves the active Conversation and its controls usable", async (context) => {
  configure(context, { SEARCH_LIMIT: "2", SEARCH_WINDOW_SECONDS: "60" });
  const [owner, peer] = await matchedPair(context, "text");
  const { pairId } = owner!.scope;
  const rejected = await owner!.command({ action: "next", pairId });
  assert.ok(!rejected.ok && rejected.reason === "rate-limited");
  assert.ok(rejected.retryAfterSeconds > 0 && rejected.retryAfterSeconds <= 60);
  assert.ok((await owner!.command({ action: "leave", pairId })).ok);
  assert.equal((await peer!.wait("departed")).pairId, peer!.scope.pairId);
});
