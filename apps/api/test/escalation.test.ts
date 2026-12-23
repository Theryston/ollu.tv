import { getDrizzleToken } from "@nestjs/drizzle";
import { adminBansSchema, reportQueueSchema } from "@ollu/contracts";
import { eq, sql } from "drizzle-orm";
import { Redis } from "ioredis";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { test, type TestContext } from "node:test";
import { AppConfig } from "../src/config/config.module.js";
import { conversations } from "../src/modules/conversations/conversations.schema.js";
import type { Database } from "../src/modules/database/database.module.js";
import { tokenHash } from "../src/modules/guests/services/resolve-guest.service.js";
import { reports } from "../src/modules/reports/reports.schema.js";
import { SignalsRepository } from "../src/modules/signals/signals.repository.js";
import { users } from "../src/modules/users/users.schema.js";
import { createAdmin, queue, signIn } from "./admin-client.js";
import { startApiInstance } from "./presence-client.js";

async function setup(context: TestContext) {
  const namespace = randomUUID();
  const app = await startApiInstance(context, namespace);
  const first = await app.getUrl();
  const second = await (await startApiInstance(context, namespace)).getUrl();
  const db = app.get<Database>(getDrizzleToken());
  const redis = new Redis(app.get(AppConfig).redisUrl);
  context.after(() => redis.disconnect());
  const admin = await signIn(first, createAdmin());
  async function guest() {
    const token = randomUUID();
    const [row] = await db.insert(users).values({ isGuest: true, guestTokenHash: tokenHash(token) }).returning();
    assert.ok(row);
    return { id: row.id, cookie: "ollu.guest=" + token };
  }
  const target = await guest();
  const path = first + "/admin/visitors/" + target.id + "/bans";
  const history = async () => adminBansSchema.parse(await (await fetch(path, { headers: { cookie: admin } })).json());
  const post = (url: string, cookie: string, body: unknown) => fetch(url, {
    method: "POST", headers: { cookie, "Content-Type": "application/json" }, body: JSON.stringify(body),
  });
  async function decide(action: "ban" | "lift" | "reverse") {
    const state = await history();
    const response = await post(path, admin, { action, previous: state.banEvents[0]?.id ?? null,
      until: state.bannedUntil, reason: "Synthetic decision" });
    assert.equal(response.status, 200);
  }
  async function reporter(signal: string | null = randomUUID().replaceAll("-", "")) {
    const from = await guest();
    const [key, field] = await app.get(SignalsRepository).observation(from.id, signal);
    await redis.hset(key, field, Date.now());
    await redis.expire(key, 300);
    return async () => {
      const [row] = await db.insert(conversations).values({
        firstGuestId: from.id, secondGuestId: target.id, startedAt: new Date(), endedAt: new Date(),
        endReason: "leave", mode: "text",
      }).returning();
      assert.ok(row);
      return async (url = first) => {
        const response = await post(url + "/reports", from.cookie, { conversationId: row.id, reason: "spam" });
        assert.equal(response.status, 200);
        return row.id;
      };
    };
  }
  async function report(signal?: string | null) {
    return (await (await reporter(signal))())();
  }
  const review = (id: string, decision: string, cookie = admin) =>
    post(first + "/admin/reports/" + id + "/eligibility", cookie, { decision });
  const list = async () => reportQueueSchema.parse(await (await queue(first, admin)).json())
    .filter(row => row.reportedId === target.id);
  return { db, first, second, target, reporter, report, history, decide, review, list, post };
}

test("only fresh distinct reporters escalate across workers and reversals undo only automatic steps", async context => {
  const { first, second, reporter, report, history, decide, target, post, list } = await setup(context);
  await decide("ban");
  await decide("lift");
  const repeat = await reporter();
  await (await repeat())();
  await (await repeat())();
  await report();
  assert.equal((await history()).banned, false);
  const third = await (await reporter())();
  const fourth = await (await reporter())();
  await Promise.all([third(first), third(second), fourth(second)]);
  const state = await history();
  assert.equal(state.banEvents.length, 3);
  const initial = state.banEvents[0]!;
  assert.equal(initial.automaticLevel, 1);
  assert.equal(initial.accountId, null);
  assert.equal(initial.until! - initial.createdAt, 86_400_000);
  const evidence = (await list()).filter(row => initial.reportIds?.includes(row.id));
  assert.equal(new Set(evidence.map(row => row.reporterId)).size, 3);
  assert.equal((await post(second + "/guest/session", target.cookie, {})).status, 403);
  await decide("reverse");
  await third();
  for (const level of [1, 2, 3]) {
    await report();
    await report();
    assert.equal((await history()).banned, false);
    await report();
    const current = await history();
    assert.ok(current.banned);
    const event = current.banEvents[0]!;
    assert.equal(event.automaticLevel, level);
    if (level === 3) assert.equal(current.bannedUntil, null);
    else {
      assert.equal(event.until! - event.createdAt, (level === 1 ? 1 : 7) * 86_400_000);
      await decide("lift");
    }
  }
});

test("missing and overlapping signals require review and stale decisions cannot count twice", async context => {
  const { report, history, list, review, target } = await setup(context);
  await report("a".repeat(32));
  await report("a".repeat(32));
  await report(null);
  const rows = await list();
  assert.deepEqual(rows.map(row => row.eligibility), ["review", "review", "review"]);
  assert.equal((await history()).banned, false);
  const id = rows[0]!.id;
  assert.equal((await review(id, "confirmed", target.cookie)).status, 401);
  assert.equal((await review(id, "invalid")).status, 400);
  assert.equal((await review(id, "excluded")).status, 200);
  assert.equal((await review(id, "confirmed")).status, 409);
  await report();
  assert.equal((await review(rows[1]!.id, "confirmed")).status, 200);
  assert.equal((await history()).banned, false);
  const confirm = () => review(rows[2]!.id, "confirmed");
  assert.deepEqual((await Promise.all([confirm(), confirm()])).map(r => r.status).sort(), [200, 409]);
  assert.equal((await history()).banEvents.length, 1);
});

test("expired reports and archived reports do not trigger a Ban", async context => {
  const { db, report, history } = await setup(context);
  const old = await report();
  const archived = await report();
  await db.update(reports).set({ createdAt: sql`now() - interval '720 hours'` }).where(eq(reports.conversationId, old));
  await db.update(reports).set({ deletedAt: new Date() }).where(eq(reports.conversationId, archived));
  await report();
  await report();
  assert.equal((await history()).banned, false);
  await report();
  assert.equal((await history()).banned, true);
});

test("an automatic Ban supports Appeals and natural expiry preserves the step without stacking reports", async context => {
  const { db, first, report, target, history, post } = await setup(context);
  for (let i = 0; i < 3; i++) await report();
  const issued = (await history()).banEvents[0]!;
  const appeal = () => post(first + "/guest/appeals", target.cookie, {
    banId: issued.id, until: issued.until, note: "Please review",
  });
  assert.equal((await appeal()).status, 200);
  await report();
  assert.equal((await history()).banEvents.length, 1);
  await db.update(users).set({ bannedUntil: new Date(Date.now() - 1000) }).where(eq(users.id, target.id));
  assert.equal((await appeal()).status, 409);
  await report();
  await report();
  assert.equal((await history()).banned, false);
  await report();
  assert.equal((await history()).banEvents[0]?.automaticLevel, 2);
});
