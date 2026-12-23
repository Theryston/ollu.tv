import { reportQueueSchema } from "@ollu/contracts";
import { matchedPair } from "./match-client.js";
import { getDrizzleToken } from "@nestjs/drizzle";
import { eq, sql } from "drizzle-orm";
import { accounts, adminSessions } from "../src/modules/admin/admin.schema.js";
import { AdminRepository } from "../src/modules/admin/admin.repository.js";
import type { Database } from "../src/modules/database/database.module.js";
import assert from "node:assert/strict";
import { createAdmin, login, queue, session, signIn } from "./admin-client.js";
import { randomUUID } from "node:crypto";
import { test } from "node:test";
import { guest, startApi, startApiInstance } from "./presence-client.js";

test("only locally provisioned Administrator credentials grant dashboard access", async (context) => {
  const credentials = createAdmin();
  const url = await startApi(context);
  for (const cookie of ["", await guest(url), "ollu.admin=invalid"]) {
    assert.equal((await session(url, cookie)).status, 401);
    assert.equal((await queue(url, cookie)).status, 401);
  }
  assert.equal((await login(url, { ...credentials, password: "wrong" })).status, 401);
  assert.equal((await login(url, { ...credentials, role: "admin" })).status, 400);
  const response = await login(url, credentials);
  assert.equal(response.status, 200);
  const header = response.headers.get("set-cookie");
  assert.ok(header?.includes("HttpOnly"));
  assert.ok(header?.includes("SameSite=Strict"));
  const granted = await session(url, header!.split(";")[0]!);
  assert.equal(granted.status, 200);
  assert.deepEqual(await granted.json(), { authenticated: true });
});

test("sign-out revokes only this session and disallows cross-origin writes", async (context) => {
  const url = await startApi(context);
  const credentials = createAdmin();
  const cookie = await signIn(url, credentials);
  const other = await signIn(url, credentials);
  const logout = (headers: Record<string, string>) => fetch(new URL("/admin/logout", url), { method: "POST", headers });
  assert.equal((await logout({ cookie, origin: "https://other.example" })).status, 403);
  assert.equal((await logout({ cookie })).status, 200);
  assert.equal((await session(url, cookie)).status, 401);
  assert.equal((await queue(url, cookie)).status, 401);
  assert.equal((await logout({ cookie })).status, 401);
  assert.equal((await session(url, other)).status, 200);
});

test("access requires current privileges, less than 30 minutes idle and less than 12 hours signed in", async (context) => {
  const app = await startApiInstance(context);
  const url = await app.getUrl();
  const credentials = createAdmin();
  const cookie = await signIn(url, credentials);
  const db = app.get<Database>(getDrizzleToken());
  const account = eq(accounts.email, credentials.email);
  const [record] = await db.update(accounts).set({ isAdministrator: false }).where(account).returning({ id: accounts.id });
  assert.ok(record);
  assert.equal((await session(url, cookie)).status, 401);
  assert.equal((await queue(url, cookie)).status, 401);
  assert.equal((await login(url, credentials)).status, 401);
  await db.update(accounts).set({ isAdministrator: true }).where(account);
  const sessions = eq(adminSessions.accountId, record.id);
  async function accessAfter(age: number, idle: number) {
    await db.update(adminSessions).set({
      createdAt: sql`statement_timestamp() - make_interval(secs => ${age})`,
      updatedAt: sql`statement_timestamp() - make_interval(secs => ${idle})`,
    }).where(sessions);
    return (await session(url, cookie)).status;
  }
  assert.equal(await accessAfter(3600, 1795), 200);
  assert.equal(await accessAfter(3600, 1800), 401);
  assert.equal((await queue(url, cookie)).status, 401);
  assert.equal(await accessAfter(43195, 10), 200);
  assert.equal(await accessAfter(43200, 1), 401);
});

test("archived Accounts and signed-out sessions are inaccessible without touching other sessions", async (context) => {
  const app = await startApiInstance(context);
  const db = app.get<Database>(getDrizzleToken());
  const rollback = new Error("Roll back synthetic Administrator records");
  await assert.rejects(db.transaction(async (tx) => {
    const repository = new AdminRepository(tx);
    const email = randomUUID() + "@example.org";
    await repository.create(email, randomUUID());
    const credentials = await repository.credentials(email);
    assert.ok(credentials);
    const first = randomUUID();
    const other = randomUUID();
    await repository.signIn(credentials, first);
    await repository.signIn(credentials, other);
    assert.ok(await repository.authorize(first));
    const closed = await repository.signOut(first);
    assert.ok(closed?.deletedAt);
    assert.deepEqual(closed.updatedAt, closed.deletedAt);
    assert.equal(await repository.signOut(first), undefined);
    assert.equal(await repository.authorize(first), false);
    assert.equal(await repository.authorize(other), true);
    await tx.update(accounts).set({ deletedAt: sql`statement_timestamp()` }).where(eq(accounts.id, credentials.id));
    assert.equal(await repository.authorize(other), false);
    assert.equal(await repository.credentials(email), undefined);
    throw rollback;
  }), rollback);
});

test("the private queue contains each side of a Conversation once without history or moderation data", async (context) => {
  const [owner, peer] = await matchedPair(context, "text");
  assert.ok(owner && peer);
  const { conversationId, pairId } = owner.scope;
  await owner.command({ action: "leave", pairId });
  const token = await signIn(owner.url, createAdmin());
  const submit = (cookie: string, reason: string, comment?: string) => fetch(owner.url + "/reports", {
    method: "POST", headers: { cookie, "Content-Type": "application/json" },
    body: JSON.stringify({ conversationId, reason, comment }),
  });
  const start = Date.now();
  assert.equal((await submit(owner.cookie, "spam", "Synthetic case")).status, 200);
  assert.equal((await submit(owner.cookie, "other")).status, 200);
  assert.equal((await submit(peer.cookie, "privacy")).status, 200);
  const response = await queue(owner.alternateUrl, token);
  assert.equal(response.status, 200);
  assert.equal(response.headers.get("cache-control"), "private, no-store");
  const cases = reportQueueSchema.parse(await response.json()).filter((entry) => entry.conversationId === conversationId);
  assert.equal(cases.length, 2);
  const [second, first] = cases;
  assert.ok(first && second);
  assert.ok(start <= first.submittedAt && first.submittedAt <= second.submittedAt && second.submittedAt <= Date.now());
  assert.equal(first.reason, "spam");
  assert.equal(first.comment, "Synthetic case");
  assert.equal(second.reason, "privacy");
  assert.equal(second.comment, null);
  assert.notEqual(first.reporterId, first.reportedId);
  assert.equal(first.reportedId, second.reporterId);
  assert.equal(first.reporterId, second.reportedId);
});
