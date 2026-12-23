import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { randomUUID } from "node:crypto";

export function createAdmin() {
  const email = randomUUID() + "@example.org";
  const password = randomUUID();
  const result = spawnSync("nub", ["src/admin.ts", "create", email], { input: password + "\n", encoding: "utf8" });
  assert.equal(result.status, 0, result.stderr);
  assert.ok(!result.stdout.includes(password));
  return { email, password };
}

export function login(url: string, credentials: unknown) {
  return fetch(new URL("/admin/login", url), {
    method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(credentials),
  });
}

export function queue(url: string, cookie: string) {
  return fetch(new URL("/admin/reports", url), { headers: { cookie } });
}

export function session(url: string, cookie: string) {
  return fetch(new URL("/admin/session", url), { headers: { cookie } });
}

export async function signIn(url: string, credentials: ReturnType<typeof createAdmin>) {
  const response = await login(url, credentials);
  const cookie = response.headers.get("set-cookie")?.split(";")[0];
  assert.ok(cookie);
  return cookie;
}
