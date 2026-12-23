import { getDrizzleToken } from "@nestjs/drizzle";
import { adminBansSchema } from "@ollu/contracts";
import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { test } from "node:test";
import type { Database } from "../src/modules/database/database.module.js";
import { tokenHash } from "../src/modules/guests/services/resolve-guest.service.js";
import { users } from "../src/modules/users/users.schema.js";
import { createAdmin, signIn } from "./admin-client.js";
import { confirmAge, startApiInstance } from "./presence-client.js";

test("only an Administrator can ban a Guest indefinitely and lift the same Ban early", async context => {
  const app = await startApiInstance(context);
  const url = await app.getUrl();
  const cookie = await signIn(url, createAdmin());
  const token = randomBytes(32).toString("base64url");
  const guest = "ollu.guest=" + token;
  const [row] = await app.get<Database>(getDrizzleToken()).insert(users)
    .values({ isGuest: true, guestTokenHash: tokenHash(token) }).returning();
  assert.ok(row);
  const path = url + "/admin/visitors/" + row.id;
  const detail = async () => adminBansSchema.parse(await (await fetch(path + "/bans", { headers: { cookie } })).json());
  const change = (body: unknown, auth = cookie) => fetch(path + "/bans", {
    method: "POST", headers: { cookie: auth, "Content-Type": "application/json" }, body: JSON.stringify(body),
  });
  const ban = { action: "ban", reason: "Synthetic spam", until: null, previous: null };
  assert.equal((await change(ban, guest)).status, 401);
  assert.equal((await change({ ...ban, until: Date.now() - 1000 })).status, 400);
  assert.equal((await change({ ...ban, reason: " " })).status, 400);
  const results = await Promise.all([change(ban), change(ban)]);
  assert.deepEqual(results.map(r => r.status).sort(), [200, 409]);
  assert.equal((await confirmAge(url, guest)).status, 403);
  const banned = await detail();
  assert.equal(banned.banned, true);
  assert.equal(banned.bannedUntil, null);
  const [entry] = banned.banEvents;
  assert.ok(entry?.accountId && entry.createdAt);
  assert.equal(entry.reason, ban.reason);
  const lift = { action: "lift", reason: "Reviewed", previous: entry.id, until: null };
  assert.equal((await change(lift)).status, 200);
  assert.equal((await confirmAge(url, guest)).status, 200);
  const restored = await detail();
  assert.equal(restored.banned, false);
  assert.deepEqual(restored.banEvents.map(row => row.action), ["lift", "ban"]);
  assert.equal((await change(ban)).status, 409);
});

test("legacy Bans can be reversed and new fixed Bans expire without an Administrator", async context => {
  const app = await startApiInstance(context);
  const url = await app.getUrl();
  const cookie = await signIn(url, createAdmin());
  const token = randomBytes(32).toString("base64url");
  const guest = "ollu.guest=" + token;
  const until = Date.now() + 60_000;
  const [row] = await app.get<Database>(getDrizzleToken()).insert(users)
    .values({ isGuest: true, guestTokenHash: tokenHash(token), bannedUntil: new Date(until) }).returning();
  assert.ok(row);
  const path = url + "/admin/visitors/" + row.id + "/bans";
  const change = (body: unknown) => fetch(path, {
    method: "POST", headers: { cookie, "Content-Type": "application/json" }, body: JSON.stringify(body),
  });
  const reverse = { action: "reverse", reason: "Mistake", previous: null, until };
  assert.equal((await change({ ...reverse, until: null })).status, 409);
  const corrected = adminBansSchema.parse(await (await change(reverse)).json());
  assert.equal(corrected.banned, false);
  assert.equal(corrected.banEvents[0]?.action, "reverse");
  const expires = Date.now() + 1500;
  const issued = adminBansSchema.parse(await (await change({
    action: "ban", reason: "New incident", until: expires, previous: corrected.banEvents[0]?.id,
  })).json());
  assert.equal(issued.bannedUntil, expires);
  assert.equal((await confirmAge(url, guest)).status, 403);
  await new Promise(resolve => setTimeout(resolve, expires - Date.now() + 50));
  assert.equal((await confirmAge(url, guest)).status, 200);
  const expired = adminBansSchema.parse(await (await fetch(path, { headers: { cookie } })).json());
  assert.equal(expired.banned, false);
  assert.equal(expired.banEvents[0]?.until, expires);
});
