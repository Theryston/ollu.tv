import { getDrizzleToken } from "@nestjs/drizzle";
import { openGuestSessionSchema, guestBanSchema } from "@ollu/contracts";
import { eq } from "drizzle-orm";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { test } from "node:test";
import type { Database } from "../src/modules/database/database.module.js";
import { tokenHash } from "../src/modules/guests/services/resolve-guest.service.js";
import { users } from "../src/modules/users/users.schema.js";
import { confirmAge, startApiInstance } from "./presence-client.js";

const fingerprint = "a".repeat(32);
const changed = "b".repeat(32);
function session(url: string, body: unknown, cookie = "") {
  return fetch(url + "/guest/session", {
    method: "POST", headers: { cookie, "Content-Type": "application/json" }, body: JSON.stringify(body),
  });
}

function issued(response: Response) {
  const cookie = response.headers.get("set-cookie")?.split(";")[0];
  assert.ok(cookie?.startsWith("ollu.guest="));
  return cookie!;
}

test("recognition requires both signals, preserves the Guest across workers and respects newer Bans", async context => {
  const namespace = randomUUID();
  const api = await startApiInstance(context, namespace);
  const first = await api.getUrl();
  const other = await (await startApiInstance(context, namespace)).getUrl();
  const db = api.get<Database>(getDrizzleToken());
  const identity = async (cookie: string) => {
    const [row] = await db.select({ id: users.id }).from(users)
      .where(eq(users.guestTokenHash, tokenHash(cookie.slice("ollu.guest=".length))));
    return row?.id;
  };
  const opened = await session(first, { fingerprint });
  const cookie = issued(opened);
  const id = await identity(cookie);
  assert.ok(id);
  const { browserKey } = openGuestSessionSchema.parse(await opened.json());
  assert.ok(browserKey);
  assert.equal((await confirmAge(first, cookie)).status, 200);
  const proof = { fingerprint, browserKey };
  assert.equal((await session(other, { ...proof, id })).status, 400);
  assert.equal((await session(other, proof, "ollu.guest=invalid")).status, 403);
  for (const missing of [{ fingerprint }, { fingerprint: changed, browserKey }, {}]) {
    const fresh = await session(other, missing);
    assert.notEqual(await identity(issued(fresh)), id);
    assert.equal(openGuestSessionSchema.parse(await fresh.json()).ageConfirmed, false);
  }

  const update = await session(first, { fingerprint: changed }, cookie);
  assert.equal(update.headers.has("set-cookie"), false);
  const updated = openGuestSessionSchema.parse(await update.json());
  assert.equal(updated.ageConfirmed, true);
  const restored = await session(other, { fingerprint: changed, browserKey: updated.browserKey });
  const replacement = issued(restored);
  assert.equal(await identity(replacement), id);
  assert.equal(await identity(cookie), undefined);
  const result = openGuestSessionSchema.parse(await restored.json());
  assert.equal(result.ageConfirmed, true);
  assert.ok(result.browserKey);
  assert.notEqual(result.browserKey, updated.browserKey);
  assert.equal((await session(first, { fingerprint: changed, browserKey: updated.browserKey })).status, 409);

  const until = new Date(Date.now() + 60_000);
  await db.update(users).set({ bannedUntil: until }).where(eq(users.id, id));
  const denied = await session(first, { fingerprint: changed, browserKey: result.browserKey });
  assert.equal(denied.status, 403);
  assert.equal(guestBanSchema.parse(await denied.json()).until, until.getTime());
  const banned = issued(denied);
  assert.equal(await identity(banned), id);
  const appeal = await fetch(other + "/guest/appeals", {
    method: "POST", headers: { cookie: banned, "Content-Type": "application/json" },
    body: JSON.stringify({ until: until.getTime(), note: "" }),
  });
  assert.equal(appeal.status, 200);
  await db.update(users).set({ bannedUntil: null }).where(eq(users.id, id));
  assert.equal((await session(first, {}, banned)).status, 200);
});
