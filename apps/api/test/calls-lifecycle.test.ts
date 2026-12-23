import { getDrizzleToken } from "@nestjs/drizzle";
import assert from "node:assert/strict";
import { randomUUID, randomUUIDv7 } from "node:crypto";
import { test } from "node:test";
import { createApplication } from "../src/application.js";
import { CallsRepository } from "../src/modules/calls/calls.repository.js";
import { ConversationsRepository } from "../src/modules/conversations/conversations.repository.js";
import type { Database } from "../src/modules/database/database.module.js";
import { UsersRepository } from "../src/modules/users/users.repository.js";

test("only one recording can claim a Conversation and late finalization stays with the original Match", async (context) => {
  const app = await createApplication({ logger: false });
  context.after(() => app.close());
  const db = app.get<Database>(getDrizzleToken());
  const rollback = new Error("Roll back the test transaction");
  await assert.rejects(db.transaction(async (tx) => {
    const history = new ConversationsRepository(tx);
    const calls = new CallsRepository(tx);
    const guests = new UsersRepository(tx);
    const first = await guests.create({ isGuest: true, guestTokenHash: randomUUID() });
    const second = await guests.create({ isGuest: true, guestTokenHash: randomUUID() });
    const open = {
      id: randomUUIDv7(), firstGuestId: first.id, secondGuestId: second.id, mode: "voice" as const,
      startedAt: new Date(),
    };
    const next = { ...open, id: randomUUIDv7() };
    await history.record(open);
    await history.record(next);
    const namespace = randomUUID();
    const claim = (conversationId: string) => calls.claim({
      namespace, actor: { id: first.id, tab: "a" },
      scope: { conversationId, pairId: randomUUID() }, peerTab: "b", peerPairId: randomUUID(),
    });
    const saved = await claim(open.id);
    const other = await claim(next.id);
    assert.ok(saved && other);
    assert.notEqual(saved.objectKey, other.objectKey);
    assert.ok(saved.retryUntil && saved.retryUntil.getTime() > Date.now() + 29_000);
    // The first sync may prepare its room without waiting for a worker tick.
    // Neither a concurrent sync nor the periodic worker can create it twice.
    const starting = await calls.lease(namespace, saved.id);
    assert.deepEqual(starting.map(record => record.id), [saved.id]);
    assert.deepEqual(await calls.lease(namespace, saved.id), []);
    assert.deepEqual((await calls.lease(namespace)).map(record => record.id), [other.id]);
    await calls.advance(starting[0]!, { roomSid: "RM_ready" }, {});
    assert.deepEqual(await calls.lease(namespace, saved.id), []);
    const failed = await calls.finish(other.id, "failed");
    assert.ok(failed?.retryUntil);
    const retry = await claim(next.id);
    assert.ok(retry && retry.id !== failed.id);
    assert.deepEqual(retry.retryUntil, failed.retryUntil);
    assert.notEqual(retry.objectKey, failed.objectKey);
    assert.equal((await claim(open.id))?.id, saved.id);
    await history.record({ ...open, endedAt: new Date(), endReason: "next" });
    assert.equal(await claim(open.id), undefined);
    const finalized = await calls.finish(saved.id, "failed");
    assert.ok(finalized && finalized.updatedAt > saved.updatedAt);
    assert.equal(await calls.finish(saved.id, "complete"), undefined);
    assert.deepEqual(await calls.list(open.id), [finalized]);
    const archived = await calls.delete(saved.id);
    assert.ok(archived?.deletedAt);
    assert.deepEqual(archived.updatedAt, archived.deletedAt);
    assert.deepEqual(await calls.list(open.id), []);
    assert.equal(await calls.delete(saved.id), undefined);
    const restored = await calls.restore(saved.id);
    assert.ok(restored && restored.updatedAt > archived.updatedAt);
    assert.equal(await calls.restore(saved.id), undefined);
    assert.deepEqual(await calls.list(open.id), [{ ...finalized, updatedAt: restored.updatedAt }]);
    assert.deepEqual(await calls.list(next.id), [failed, retry]);
    throw rollback;
  }), (error) => error === rollback);
});
