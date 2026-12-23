import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import { test, type TestContext } from "node:test";
import { createAdmin, login, queue, session, signIn } from "./admin-client.js";
import { confirmAge, guest, startApi } from "./presence-client.js";

async function devices(context: TestContext) {
  const namespace = randomUUID();
  const first = await startApi(context, namespace);
  const second = await startApi(context, namespace);
  const credentials = createAdmin();
  const cookies = [await signIn(first, credentials), await signIn(second, credentials)];
  const unrelated = await signIn(first, createAdmin());
  const visitor = await guest(first);
  assert.equal((await confirmAge(first, visitor)).status, 200);
  async function checkAccess(status: number) {
    for (const url of [first, second]) {
      for (const cookie of cookies) {
        assert.equal((await session(url, cookie)).status, status);
        assert.equal((await queue(url, cookie)).status, status);
      }
      assert.equal((await session(url, unrelated)).status, 200);
      const response = await fetch(url + "/guest/session", { method: "POST", headers: { cookie: visitor } });
      assert.deepEqual(await response.json(), { status: "ready", ageConfirmed: true });
    }
  }
  await checkAccess(200);
  return { first, second, credentials, checkAccess };
}

test("a local password reset revokes every device across API instances", async (context) => {
  const { first, second, credentials, checkAccess } = await devices(context);
  const password = randomUUID();
  const reset = spawnSync("nub", ["src/admin.ts", "reset-password", credentials.email], {
    input: password + "\n", encoding: "utf8",
  });
  assert.equal(reset.status, 0, reset.stderr);
  await checkAccess(401);
  assert.equal((await login(first, credentials)).status, 401);
  const fresh = await signIn(second, { ...credentials, password });
  assert.equal((await queue(first, fresh)).status, 200);
});

test("deactivation revokes every device and prevents login and password recovery", async (context) => {
  const { first, second, credentials, checkAccess } = await devices(context);
  const deactivate = () => spawnSync("nub", ["src/admin.ts", "deactivate", credentials.email], { encoding: "utf8" });
  const result = deactivate();
  assert.equal(result.status, 0, result.stderr);
  await checkAccess(401);
  assert.equal((await login(first, credentials)).status, 401);
  assert.equal(deactivate().status, 1);
  const recovery = spawnSync("nub", ["src/admin.ts", "reset-password", credentials.email], { input: "replacement\n" });
  assert.equal(recovery.status, 1);
  assert.equal((await login(second, { ...credentials, password: "replacement" })).status, 401);
});
