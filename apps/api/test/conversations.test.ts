import { getDrizzleToken } from "@nestjs/drizzle";
import assert from "node:assert/strict";
import { randomUUID, randomUUIDv7 } from "node:crypto";
import { test } from "node:test";
import { createApplication } from "../src/application.js";
import { ConversationsRepository } from "../src/modules/conversations/conversations.repository.js";
import type { Database } from "../src/modules/database/database.module.js";
import { UsersRepository } from "../src/modules/users/users.repository.js";

test("a Conversation starts and ends once, separately from the next encounter and archived records", async (context) => {
  const app = await createApplication({ logger: false });
  context.after(() => app.close());
  const db = app.get<Database>(getDrizzleToken());
  const rollback = new Error("Roll back the test transaction");
  await assert.rejects(db.transaction(async (tx) => {
    const history = new ConversationsRepository(tx);
    const guests = new UsersRepository(tx);
    const first = await guests.create({ isGuest: true, guestTokenHash: randomUUID() });
    const second = await guests.create({ isGuest: true, guestTokenHash: randomUUID() });
    const id = randomUUIDv7();
    const started = {
      id, firstGuestId: first.id, secondGuestId: second.id, mode: "video" as const,
      startedAt: new Date("2026-12-01T01:02:03Z"),
    };
    await history.record(started);
    const open = await history.findById(id);
    assert.ok(open);
    assert.deepEqual(open, { ...started, createdAt: open.createdAt, updatedAt: open.createdAt,
      firstLocation: null, secondLocation: null, endedAt: null, endReason: null, deletedAt: null });
    await history.record(started);
    assert.deepEqual(await history.findById(id), open);
    const next = { ...started, id: randomUUIDv7() };
    await history.record(next);
    const other = await history.findById(next.id);
    assert.ok(other);

    const endedAt = new Date("2026-12-01T01:03:04Z");
    await history.record({ ...started, endedAt, endReason: "next" });
    const closed = await history.findById(id);
    assert.ok(closed && closed.updatedAt > open.updatedAt);
    assert.deepEqual(closed, { ...open, endedAt, endReason: "next", updatedAt: closed.updatedAt });
    await history.record({ ...started, endedAt: new Date(), endReason: "leave" });
    await history.record(started);
    assert.deepEqual(await history.findById(id), closed);

    const archived = await history.delete(id);
    assert.ok(archived?.deletedAt instanceof Date);
    assert.deepEqual(archived.deletedAt, archived.updatedAt);
    assert.equal(await history.findById(id), undefined);
    assert.equal(await history.delete(id), undefined);
    await history.record(started);
    assert.deepEqual(await history.findById(id, "deleted"), archived);
    const restored = await history.restore(id);
    assert.ok(restored);
    assert.deepEqual(await history.findById(id), { ...closed, updatedAt: restored.updatedAt });
    assert.equal(await history.restore(id), undefined);
    assert.deepEqual(await history.findById(next.id), other);
    throw rollback;
  }), (error) => error === rollback);
});
