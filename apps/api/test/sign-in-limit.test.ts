import assert from "node:assert/strict";
import { createAdmin, session } from "./admin-client.js";
import { test } from "node:test";
import { setTimeout as delay } from "node:timers/promises";
import { player, workers } from "./match-client.js";

test("only failed Administrator sign-ins consume the shared per-IP allowance", async (context) => {
  const previous = process.env;
  process.env = { ...previous, TRUSTED_PROXIES: "127.0.0.1", SIGN_IN_LIMIT: "2", SIGN_IN_WINDOW_SECONDS: "3" };
  context.after(() => { process.env = previous; });
  const [first, second] = await workers(context);
  const { email, password } = createAdmin();
  const login = (url: string, value: string, ip = "127.0.0.1") => fetch(url + "/admin/login", {
    method: "POST", headers: { "Content-Type": "application/json", "x-forwarded-for": ip },
    body: JSON.stringify({ email, password: value }),
  });
  assert.equal((await login(first, "wrong")).status, 401);
  const cookie = (await login(first, password)).headers.get("set-cookie")?.split(";")[0];
  assert.ok(cookie);
  assert.equal((await login(second, "wrong")).status, 401);
  const rejected = await login(first, password);
  assert.equal(rejected.status, 429);
  assert.equal(rejected.headers.get("set-cookie"), null);
  const seconds = Number(rejected.headers.get("retry-after"));
  assert.ok(seconds > 0 && seconds <= 3);
  assert.deepEqual(await rejected.json(), { reason: "rate-limited", retryAfterSeconds: seconds });
  assert.equal((await login(second, password, "192.0.2.2")).status, 200);
  assert.equal((await session(second, cookie)).status, 200);
  const visitor = await player(context, first, "BR", "US");
  assert.ok((await visitor.start()).ok);
  await delay(seconds * 1_000);
  assert.equal((await login(second, password)).status, 200);
});
