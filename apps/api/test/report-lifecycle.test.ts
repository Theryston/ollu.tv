import { getDrizzleToken } from "@nestjs/drizzle";
import assert from "node:assert/strict";
import { randomUUID, randomUUIDv7 } from "node:crypto";
import { test } from "node:test";
import { createApplication } from "../src/application.js";
import { ConversationsRepository } from "../src/modules/conversations/conversations.repository.js";
import type { Database } from "../src/modules/database/database.module.js";
import { SignalsRepository } from "../src/modules/signals/signals.repository.js";
import { ReportsRepository } from "../src/modules/reports/reports.repository.js";
import { UsersRepository } from "../src/modules/users/users.repository.js";

test("archiving and restoring one Report preserves the partner's independent Report", async (context) => {
  const app = await createApplication({ logger: false });
  context.after(() => app.close());
  const db = app.get<Database>(getDrizzleToken());
  const rollback = new Error("Roll back the test transaction");
  await assert.rejects(db.transaction(async (tx) => {
    const history = new ConversationsRepository(tx);
    const reports = new ReportsRepository(tx, app.get(SignalsRepository));
    const guests = new UsersRepository(tx);
    const first = await guests.create({ isGuest: true, guestTokenHash: randomUUID() });
    const second = await guests.create({ isGuest: true, guestTokenHash: randomUUID() });
    const conversationId = randomUUIDv7();
    await history.record({
      id: conversationId, firstGuestId: first.id, secondGuestId: second.id, mode: "text", startedAt: new Date(),
    });
    const [legacy] = await reports.list(first.id);
    assert.equal(legacy?.partner, null);
    const one = await reports.save(first.id, { conversationId, reason: "other", comment: "Synthetic" });
    const two = await reports.save(second.id, { conversationId, reason: "privacy" });
    assert.ok(one && one !== "expired" && two && two !== "expired");
    assert.equal(one.reportedId, second.id);
    assert.equal(two.reportedId, first.id);
    const archived = await reports.delete(one.id);
    assert.ok(archived?.deletedAt instanceof Date);
    assert.deepEqual(archived.deletedAt, archived.updatedAt);
    assert.ok(archived.updatedAt >= one.updatedAt);
    assert.equal(await reports.findById(one.id), undefined);
    assert.deepEqual(await reports.findById(one.id, "deleted"), archived);
    assert.equal(await reports.delete(one.id), undefined);
    const restored = await reports.restore(one.id);
    assert.ok(restored);
    assert.deepEqual(await reports.findById(one.id), { ...one, updatedAt: restored.updatedAt });
    assert.equal(await reports.restore(one.id), undefined);
    assert.deepEqual(await reports.findById(two.id), two);
    throw rollback;
  }), (error) => error === rollback);
});
