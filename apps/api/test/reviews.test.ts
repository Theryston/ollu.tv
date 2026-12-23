import { messages } from "../src/modules/chat/chat.schema.js";
import type { AdminVisitorQuery } from "@ollu/contracts";
import { AttachmentStorage } from "../src/modules/chat/attachment-storage.js";
import { callRecordings, videoRecordings } from "../src/modules/calls/calls.schema.js";
import { ReviewsRepository } from "../src/modules/reviews/reviews.repository.js";
import { accounts } from "../src/modules/admin/admin.schema.js";
import { conversations } from "../src/modules/conversations/conversations.schema.js";
import { getDrizzleToken } from "@nestjs/drizzle";
import { eq, sql } from "drizzle-orm";
import { startApiInstance } from "./presence-client.js";
import type { Database } from "../src/modules/database/database.module.js";
import { users } from "../src/modules/users/users.schema.js";
import assert from "node:assert/strict";
import { test } from "node:test";
import { randomUUID } from "node:crypto";
import { adminHistorySchema, adminVisitorDetailSchema, adminVisitorsSchema, reportQueueSchema } from "@ollu/contracts";
import { createAdmin, queue, signIn } from "./admin-client.js";
import { pair } from "./chat-client.js";

test("an Administrator can find both visitors from a Report and open their history with an audit trail", async (context) => {
  const [owner, peer] = await pair(context);
  assert.ok(owner && peer);
  const { conversationId } = owner.scope;
  assert.ok((await owner.send({ clientId: randomUUID(), text: "Synthetic chat" })).ok);
  assert.equal((await fetch(owner.url + "/reports", {
    method: "POST", headers: { cookie: owner.cookie, "Content-Type": "application/json" },
    body: JSON.stringify({ conversationId, reason: "privacy" }),
  })).status, 200);
  const cookie = await signIn(owner.url, createAdmin());
  const report = reportQueueSchema.parse(await (await queue(owner.url, cookie)).json())
    .find(row => row.conversationId === conversationId);
  assert.ok(report);
  const get = (path: string, token = cookie) => fetch(owner.url + "/admin/" + path, { headers: { cookie: token } });
  assert.equal((await get("visitors", peer.cookie)).status, 401);
  assert.equal((await get("visitors?page=0")).status, 400);
  const result = adminVisitorsSchema.parse(await (await get("visitors?status=active&search=" + report.reportedId)).json());
  assert.equal(result.total, 1);
  assert.equal(result.visitors[0]?.reportsReceived, 1);
  assert.equal(result.visitors[0]?.conversations, 1);
  for (const id of [report.reporterId, report.reportedId]) {
    const detail = adminVisitorDetailSchema.parse(await (await get("visitors/" + id)).json());
    assert.equal(detail.history[0]?.id, conversationId);
    assert.equal(detail.reports[0]?.id, report.id);
    assert.equal(detail.reportsSent, Number(id === report.reporterId));
  }
  const path = "conversations/" + conversationId;
  assert.equal((await get(path, owner.cookie)).status, 401);
  const response = await get(path);
  assert.equal(response.status, 200);
  assert.equal(response.headers.get("cache-control"), "private, no-store");
  const history = adminHistorySchema.parse(await response.json());
  assert.equal(history.messages[0]?.text, "Synthetic chat");
  assert.equal(history.messages[0]?.senderId, report.reporterId);
  assert.deepEqual(history.reviews.map(row => row.kind), ["history"]);
  const other = await signIn(owner.url, createAdmin());
  const again = adminHistorySchema.parse(await (await get(path, other)).json());
  assert.equal(again.reviews.length, 2);
  assert.notEqual(again.reviews[0]?.accountId, history.reviews[0]?.accountId);
  assert.deepEqual(again.reviews[1], history.reviews[0]);
});

test("only active timed Bans expose an expiry and archiving a review leaves other reviews intact", async (context) => {
  const app = await startApiInstance(context);
  const db = app.get<Database>(getDrizzleToken());
  const rollback = new Error("Roll back synthetic reviews");
  await assert.rejects(db.transaction(async tx => {
    const repository = new ReviewsRepository(tx);
    const [user, peer] = await tx.insert(users).values([
      { isGuest: true, guestTokenHash: randomUUID(), bannedUntil: sql`'infinity'::timestamptz` },
      { isGuest: true, guestTokenHash: randomUUID(), bannedUntil: new Date(0) },
    ]).returning({ id: users.id });
    assert.ok(user && peer);
    const expired = adminVisitorsSchema.parse(await repository.list({ search: peer.id, status: "active", page: 1 }));
    assert.equal(expired.visitors[0]?.bannedUntil, null);
    const result = await repository.list({ search: user.id, status: "banned", page: 1 });
    assert.equal(result.visitors[0]?.banned, true);
    assert.equal(result.visitors[0]?.bannedUntil, null);
    const [admin] = await tx.insert(accounts).values({
      email: randomUUID() + "@example.org", passwordHash: randomUUID(), isAdministrator: true,
    }).returning();
    const [conversation] = await tx.insert(conversations).values({
      firstGuestId: user.id, secondGuestId: peer.id, startedAt: new Date(), mode: "voice",
    }).returning();
    assert.ok(admin && conversation);
    const entry = { accountId: admin.id, conversationId: conversation.id, kind: "history" } as const;
    const first = await repository.log(entry);
    const second = await repository.log(entry);
    const archived = await repository.delete(first.id);
    assert.ok(archived?.deletedAt && archived.updatedAt >= first.updatedAt);
    assert.deepEqual(archived.deletedAt, archived.updatedAt);
    assert.equal(await repository.findById(first.id), undefined);
    assert.deepEqual(await repository.findById(first.id, "deleted"), archived);
    assert.equal(await repository.delete(first.id), undefined);
    const restored = await repository.restore(first.id);
    assert.ok(restored && restored.updatedAt >= archived.updatedAt);
    assert.deepEqual(await repository.findById(first.id), { ...first, updatedAt: restored.updatedAt });
    assert.equal(await repository.restore(first.id), undefined);
    assert.deepEqual(await repository.findById(second.id), second);
    throw rollback;
  }), rollback);
});

test("an Administrator can replay only the recording belonging to the selected Conversation", async context => {
  for (const key of Object.keys(process.env)) if (key.startsWith("S3_")) delete process.env[key];
  const app = await startApiInstance(context);
  const db = app.get<Database>(getDrizzleToken());
  const url = await app.getUrl();
  const cookie = await signIn(url, createAdmin());
  const storage = app.get(AttachmentStorage);
  const [user, peer] = await db.insert(users).values([
    { isGuest: true, guestTokenHash: randomUUID() }, { isGuest: true, guestTokenHash: randomUUID() },
  ]).returning();
  assert.ok(user && peer);
  const participants = { firstGuestId: user.id, secondGuestId: peer.id, startedAt: new Date(),
    endedAt: new Date(), endReason: "leave" } as const;
  const [voice, video] = await db.insert(conversations).values([
    { ...participants, mode: "voice" }, { ...participants, mode: "video" },
  ]).returning();
  assert.ok(voice && video);
  const objectKey = "test/" + randomUUID();
  const bytes = Buffer.from("synthetic recording");
  await storage.store(objectKey, "video/mp4", bytes);
  try {
    const [file] = await db.insert(videoRecordings).values({
      conversationId: video.id, objectKey, namespace: randomUUID(), status: "complete",
    }).returning();
    assert.ok(file);
    const get = (path: string) => fetch(url + "/admin/conversations/" + path, { headers: { cookie } });
    const path = "/recordings/" + file.id;
    assert.equal((await get(voice.id + path)).status, 404);
    const response = await get(video.id + path);
    assert.equal(response.status, 200);
    assert.equal(response.headers.get("content-type"), "video/mp4");
    assert.deepEqual(Buffer.from(await response.arrayBuffer()), bytes);
    const result = adminHistorySchema.parse(await (await get(video.id)).json());
    assert.deepEqual(result.recordings, [{ id: file.id, status: "complete", available: true }]);
    assert.deepEqual(result.reviews.map(entry => entry.kind), ["history", "recording"]);
  } finally {
    await db.update(videoRecordings).set({ deletedAt: new Date() }).where(eq(videoRecordings.objectKey, objectKey));
    await storage.discard(objectKey);
  }
});

test("advanced filters use the visitor's own location, sent attachments and actual elapsed call time", async context => {
  const app = await startApiInstance(context);
  const db = app.get<Database>(getDrizzleToken());
  await assert.rejects(db.transaction(async tx => {
    const repo = new ReviewsRepository(tx);
    const [a, b] = await tx.insert(users).values([{ isGuest: true }, { isGuest: true }]).returning();
    assert.ok(a && b);
    const [call] = await tx.insert(conversations).values({
      firstGuestId: a.id, secondGuestId: b.id, startedAt: new Date(), mode: "video",
      firstLocation: { city: "Porto", country: "PT" }, secondLocation: { city: "Recife", country: "BR" },
    }).returning();
    assert.ok(call);
    await tx.insert(callRecordings).values({ conversationId: call.id, objectKey: randomUUID(), elapsedMs: 120001 });
    await tx.insert(messages).values({ senderId: b.id, clientId: randomUUID(), sequence: 1, conversationId: call.id,
      attachmentType: "image/jpeg", viewOnce: true, text: "" });
    const find = async (search: string, query: Partial<AdminVisitorQuery>) =>
      (await repo.list({ page: 1, status: "all", search, ...query })).total;
    assert.equal(await find(b.id, { mode: "calls", city: "recife", country: "BR", minutes: "2", media: "once" }), 1);
    assert.equal(await find(a.id, { media: "any" }), 0);
    assert.equal(await find(a.id, { city: "Recife" }), 0);
    assert.equal(await find(b.id, { mode: "voice" }), 0);
    assert.equal(await find(b.id, { mode: "video", minutes: "3" }), 0);
    assert.equal(await find(b.id, { media: "video" }), 0);
    assert.equal(await find(b.id, { media: "photo" }), 1);
    throw new Error("rollback");
  }), /rollback/);
});
