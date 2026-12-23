import { getDrizzleToken } from "@nestjs/drizzle";
import { eq, sql, type SQL } from "drizzle-orm";
import type { Database } from "../src/modules/database/database.module.js";
import { tokenHash } from "../src/modules/guests/services/resolve-guest.service.js";
import { users } from "../src/modules/users/users.schema.js";
import assert from "node:assert/strict";
import { test } from "node:test";
import { io } from "socket.io-client";
import { confirmAge, connect, guest, nextEvent, startApi, startApiInstance } from "./presence-client.js";

test("the first age confirmation follows only the same Guest across API instances", async (context) => {
  const first = await startApi(context);
  const second = await startApi(context);
  const cookie = await guest(first);
  const other = await guest(first);
  const session = async (cookie: string) => {
    const response = await fetch(new URL("/guest/session", second), { method: "POST", headers: { cookie } });
    assert.equal(response.headers.get("set-cookie"), null);
    return response.json();
  };
  const unconfirmed = { status: "ready", ageConfirmed: false };
  const confirmed = { status: "ready", ageConfirmed: true };
  assert.deepEqual(await session(cookie), unconfirmed);
  const responses = await Promise.all([confirmAge(first, cookie), confirmAge(second, cookie)]);
  for (const response of [...responses, await confirmAge(first, cookie)]) {
    assert.equal(response.status, 200);
    assert.deepEqual(await response.json(), confirmed);
  }
  assert.deepEqual(await session(cookie), confirmed);
  assert.deepEqual(await session(other), unconfirmed);
});

test("age confirmation requires an explicit declaration and a valid Guest cookie", async (context) => {
  const url = await startApi(context);
  const cookie = await guest(url);
  for (const invalid of ["", "ollu.guest=invalid"]) {
    const denied = await confirmAge(url, invalid);
    assert.equal(denied.status, 403);
    assert.equal(denied.headers.get("set-cookie"), null);
  }
  for (const body of [{}, { ageConfirmed: false }, { ageConfirmed: "true" }, { ageConfirmed: true, id: "other" }]) {
    assert.equal((await confirmAge(url, cookie, body)).status, 400);
  }
  const response = await fetch(new URL("/guest/session", url), { method: "POST", headers: { cookie } });
  assert.deepEqual(await response.json(), { status: "ready", ageConfirmed: false });
});

test("local Guest sessions and WebSockets accept localhost on the configured web port", async (context) => {
  const previous = process.env;
  process.env = {
    ...previous, NODE_ENV: "development", LOCAL_GEOJS: "false", API_HOST: "127.0.0.1", WEB_ORIGIN: "http://127.0.0.1:3410",
  };
  context.after(() => { process.env = previous; });
  const url = await startApi(context);
  const open = (origin: string) => fetch(new URL("/guest/session", url), {
    method: "POST", headers: { origin },
  });
  const origin = "http://localhost:3410";
  const response = await open(origin);
  assert.equal(response.status, 200);
  assert.equal(response.headers.get("access-control-allow-origin"), origin);
  assert.equal(response.headers.get("access-control-allow-credentials"), "true");
  const cookie = response.headers.get("set-cookie")?.split(";")[0];
  assert.ok(cookie);
  await connect(context, url, cookie, { origin });

  for (const other of ["http://localhost:3411", "https://localhost:3410", "http://localhost.example:3410"]) {
    const rejected = await open(other);
    assert.equal(rejected.status, 403);
    assert.equal(rejected.headers.get("access-control-allow-origin"), null);
  }
});

test("only the server-issued Guest cookie from an allowed origin grants socket access", async (context) => {
  const url = await startApi(context);
  const cookie = await guest(url);
  const userId = "0195bb2a-87ad-7138-bcf8-da5894394825";
  const rejected: Record<string, string>[] = [
    { Cookie: "" },
    { Cookie: `ollu.guest=${userId}` },
    { Cookie: cookie, Origin: "https://other.example" },
  ];
  for (const headers of rejected) {
    const socket = io(url, {
      auth: { userId, fingerprint: "browser" },
      transports: ["websocket"],
      extraHeaders: headers,
      reconnection: false,
    });
    context.after(() => { socket.disconnect(); });
    const error = await nextEvent(socket, "connect_error");
    assert.ok(error instanceof Error);
    assert.equal(error.message, "forbidden");
  }
});

test("a Ban during the age prompt blocks the declaration and tells the Guest when to retry", async (context) => {
  const app = await startApiInstance(context);
  const url = await app.getUrl();
  const cookie = await guest(url);
  const identity = eq(users.guestTokenHash, tokenHash(cookie.split("=")[1]!));
  const db = app.get<Database>(getDrizzleToken());
  const until = new Date(Date.now() + 60_000);
  try {
    await db.update(users).set({ bannedUntil: until }).where(identity);
    const response = await confirmAge(url, cookie);
    assert.equal(response.status, 403);
    assert.equal(response.headers.get("set-cookie"), null);
    assert.deepEqual(await response.json(), { reason: "banned", until: until.getTime() });
  } finally {
    await db.update(users).set({ bannedUntil: null }).where(identity);
  }
  const session = await fetch(url + "/guest/session", { method: "POST", headers: { cookie } });
  assert.deepEqual(await session.json(), { status: "ready", ageConfirmed: false });
});

test("only the banned Guest's session discloses the active restriction and recovers after expiry", async (context) => {
  const app = await startApiInstance(context);
  const url = await app.getUrl();
  const cookie = await guest(url);
  const hash = tokenHash(cookie.split("=")[1]!);
  const restrict = (until: Date | SQL) => app.get<Database>(getDrizzleToken()).update(users)
    .set({ bannedUntil: until }).where(eq(users.guestTokenHash, hash));
  const session = async (headers: Record<string, string>, status = 403) => {
    const response = await fetch(url + "/guest/session", { method: "POST", headers });
    assert.equal(response.status, status);
    assert.equal(response.headers.get("set-cookie"), null);
    return response.json();
  };
  try {
    await confirmAge(url, cookie);
    const until = new Date(Date.now() + 60_000);
    await restrict(until);
    assert.deepEqual(await session({ cookie }), { reason: "banned", until: until.getTime() });
    await restrict(sql`'infinity'`);
    assert.deepEqual(await session({ cookie }), { reason: "banned", until: null });
    const denied: Record<string, string>[] = [{ cookie: "ollu.guest=invalid" }, { cookie, origin: "https://other.example" }];
    for (const headers of denied) {
      assert.equal(JSON.stringify(await session(headers)).includes("banned"), false);
    }
    await restrict(new Date(0));
    assert.deepEqual(await session({ cookie }, 200), { status: "ready", ageConfirmed: true });
  } finally {
    await restrict(new Date(0));
  }
});
