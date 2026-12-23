import { getDrizzleToken } from "@nestjs/drizzle";
import assert from "node:assert/strict";
import { randomUUID, randomUUIDv7 } from "node:crypto";
import { test } from "node:test";
import { eq } from "drizzle-orm";
import { messages } from "../src/modules/chat/chat.schema.js";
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
      attachmentDigest: "synthetic", viewOnce: true,
    };
    const namespace = randomUUID();
    const failed = await chat.stageAttachment(namespace, open.id);
    const staged = await chat.stageAttachment(namespace, open.id);
    const media = { ...attachment, attachmentKey: staged.objectKey };
    // Simulate a storage write followed by a rejected SQL insert.
    await assert.rejects(chat.save(first.id, { ...send, text: "\0" }, { ...media, attachmentKey: failed.objectKey }));
    const [discard] = await chat.claimDiscards(namespace, failed.objectKey);
    assert.ok(discard && discard.updatedAt > failed.updatedAt);
    assert.equal(await chat.save(first.id, send, { ...media, attachmentKey: failed.objectKey }), undefined);
    const archivedUpload = await chat.discarded(failed.id);
    assert.ok(archivedUpload?.deletedAt && archivedUpload.updatedAt > discard.updatedAt);
    assert.equal(await chat.discarded(failed.id), undefined);
    assert.deepEqual(await chat.claimDiscards(namespace, failed.objectKey), []);
    const saved = await chat.save(first.id, send, media);
    // A lost COMMIT response must never let compensation delete a referenced object.
    assert.deepEqual(await chat.claimDiscards(namespace, staged.objectKey), []);
    const unrelated = await chat.save(first.id, other);
    assert.ok(saved && unrelated);
    assert.equal(saved.sequence, 1);
    assert.equal(saved.attachmentKey, staged.objectKey);
    assert.equal(unrelated.attachmentKey, null);
    assert.equal(unrelated.sequence, 1);
    const list = () => chat.list({ ...send, after: 0 }, 100);
    assert.deepEqual(await list(), [saved]);
    const receipt = { conversationId: open.id, pairId: send.pairId, ids: [saved.id], receipt: "read" as const };
    const access = { conversationId: open.id, pairId: randomUUID(), tab: "recipient", messageId: saved.id };
    const archived = await chat.delete(saved.id);
    assert.ok(archived?.deletedAt && archived.updatedAt > saved.updatedAt);
    assert.deepEqual(archived.updatedAt, archived.deletedAt);
    assert.deepEqual(await list(), []);
    assert.equal(await chat.delete(saved.id), undefined);
    assert.equal(await chat.reserve(first.id, access), undefined);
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
    const attempt = await chat.reserve(first.id, access);
    assert.ok(attempt);
    assert.ok(await chat.serve(first.id, { ...access, ...attempt }));
    // Advance only this synthetic opening past its deadline, without sleeping for two minutes.
    await tx.update(messages).set({ openingExpiresAt: new Date(0) }).where(eq(messages.id, saved.id));
    assert.equal(await chat.finishOpening(first.id, { ...access, ...attempt, action: "display" }), undefined);
    const retry = await chat.reserve(first.id, access);
    assert.ok(retry && retry.openingId !== attempt.openingId);
    assert.equal(await chat.serve(first.id, { ...access, ...attempt }), undefined);
    assert.ok(await chat.serve(first.id, { ...access, ...retry }));
    const [pending] = await list();
    assert.ok(pending && pending.updatedAt > read.updatedAt && pending.viewOnce && !pending.openedAt);
    await history.record({ ...open, endedAt: new Date(), endReason: "next" });
    assert.equal(await chat.save(first.id, { ...send, clientId: randomUUID() }), undefined);
    assert.equal(await chat.acknowledge(second.id, { ...receipt, ids: [reply.id] }), undefined);
    assert.equal(await chat.finishOpening(first.id, { ...access, ...retry, action: "display" }), undefined);
    assert.equal(await chat.reserve(first.id, { ...access, tab: "other" }), undefined);
    assert.deepEqual(await list(), [pending, reply]);
    assert.deepEqual(await chat.list({ ...other, after: 0 }, 100), [unrelated]);

    // A lost confirmation may be replayed briefly without refreshing the original display time.
    const stagedOnce = await chat.stageAttachment(namespace, next.id);
    const once = await chat.save(first.id, { ...other, clientId: randomUUID() }, {
      ...attachment, attachmentKey: stagedOnce.objectKey,
    });
    assert.ok(once);
    const recipient = { ...access, conversationId: next.id, messageId: once.id };
    const opening = await chat.reserve(first.id, recipient);
    assert.ok(opening);
    const display = { ...recipient, ...opening, action: "display" as const };
    assert.ok(await chat.serve(first.id, display));
    assert.ok(await chat.finishOpening(first.id, display));
    const afterDisplay = await chat.list({ ...other, after: 0 }, 100);
    assert.ok(afterDisplay[1]?.openedAt);
    assert.ok(await chat.finishOpening(first.id, display));
    assert.deepEqual(await chat.list({ ...other, after: 0 }, 100), afterDisplay);
    await tx.update(messages).set({ openingExpiresAt: new Date(0) }).where(eq(messages.id, once.id));
    assert.equal(await chat.finishOpening(first.id, display), undefined);
    assert.equal(await chat.reserve(first.id, recipient), undefined);
    assert.equal(await chat.serve(first.id, display), undefined);
    throw rollback;
  }), (error) => error === rollback);
});
