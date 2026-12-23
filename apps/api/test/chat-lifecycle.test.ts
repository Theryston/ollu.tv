import { getDrizzleToken } from "@nestjs/drizzle";
import assert from "node:assert/strict";
import { randomUUID, randomUUIDv7 } from "node:crypto";
import { test } from "node:test";
import { createApplication } from "../src/application.js";
import { ChatRepository } from "../src/modules/chat/chat.repository.js";
import { ConversationsRepository } from "../src/modules/conversations/conversations.repository.js";
import type { Database } from "../src/modules/database/database.module.js";
import { UsersRepository } from "../src/modules/users/users.repository.js";

test("archiving one message hides it without reusing its order or changing the next Conversation", async (context) => {
  const app = await createApplication({ logger: false });
  context.after(() => app.close());
  const db = app.get<Database>(getDrizzleToken());
  const rollback = new Error("Roll back the test transaction");
  await assert.rejects(db.transaction(async (tx) => {
    const history = new ConversationsRepository(tx);
    const chat = new ChatRepository(tx);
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
    const send = { conversationId: open.id, pairId: randomUUID(), text: "Hello", clientId: randomUUID() };
    const other = { ...send, conversationId: next.id };
    const attachment = {
      attachmentKey: "private/photo", attachmentType: "image/png" as const, attachmentBytes: 200,
      attachmentDigest: "synthetic",
    };
    const saved = await chat.save(first.id, send, attachment);
    const unrelated = await chat.save(first.id, other);
    assert.ok(saved && unrelated);
    assert.equal(saved.sequence, 1);
    assert.equal(saved.attachmentKey, attachment.attachmentKey);
    assert.equal(unrelated.attachmentKey, null);
    assert.equal(unrelated.sequence, 1);
    const list = () => chat.list({ ...send, after: 0 }, 100);
    assert.deepEqual(await list(), [saved]);
    const receipt = { conversationId: open.id, pairId: send.pairId, ids: [saved.id], receipt: "read" as const };
    const archived = await chat.delete(saved.id);
    assert.ok(archived?.deletedAt && archived.updatedAt > saved.updatedAt);
    assert.deepEqual(archived.updatedAt, archived.deletedAt);
    assert.deepEqual(await list(), []);
    assert.equal(await chat.delete(saved.id), undefined);
    assert.equal(await chat.acknowledge(first.id, receipt), undefined);
    assert.equal(await chat.save(first.id, send), undefined);
    const reply = await chat.save(second.id, { ...send, clientId: randomUUID() });
    assert.ok(reply && reply.sequence === 2);
    const restored = await chat.restore(saved.id);
    assert.ok(restored && restored.updatedAt > archived.updatedAt);
    assert.equal(await chat.restore(saved.id), undefined);
    assert.deepEqual(await list(), [{ ...saved, updatedAt: restored.updatedAt }, reply]);
    assert.equal(await chat.acknowledge(first.id, { ...receipt, ids: [unrelated.id] }), undefined);
    await chat.acknowledge(first.id, receipt);
    const [read] = await list();
    assert.ok(read && read.receipt === "read" && read.updatedAt > restored.updatedAt);
    await chat.acknowledge(first.id, { ...receipt, receipt: "delivered" });
    assert.deepEqual(await list(), [read, reply]);
    await history.record({ ...open, endedAt: new Date(), endReason: "next" });
    assert.equal(await chat.save(first.id, { ...send, clientId: randomUUID() }), undefined);
    assert.equal(await chat.acknowledge(second.id, { ...receipt, ids: [reply.id] }), undefined);
    assert.deepEqual(await list(), [read, reply]);
    assert.deepEqual(await chat.list({ ...other, after: 0 }, 100), [unrelated]);
    throw rollback;
  }), (error) => error === rollback);
});
