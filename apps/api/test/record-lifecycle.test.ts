import { getDrizzleToken } from "@nestjs/drizzle";
import { eq, sql } from "drizzle-orm";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { test } from "node:test";
import { createApplication } from "../src/application.js";
import type { Database } from "../src/modules/database/database.module.js";
import { UsersRepository } from "../src/modules/users/users.repository.js";
import { users } from "../src/modules/users/users.schema.js";

test("User records support scoped reads, archiving, restoration and permanent deletion", async (context) => {
  const app = await createApplication({ logger: false });
  context.after(() => app.close());
  const db = app.get<Database>(getDrizzleToken());
  assert.ok(app.get(UsersRepository) instanceof UsersRepository);
  const rollback = new Error("Roll back the test transaction");

  await assert.rejects(
    db.transaction(async (tx) => {
      const repository = new UsersRepository(tx);
      const guestTokenHash = randomUUID();
      const guest = await repository.create({ isGuest: true, guestTokenHash });
      const other = await repository.create({ isGuest: false });
      async function checkAccess(allowed: boolean) {
        assert.deepEqual(await repository.accessibleGuest(guestTokenHash), allowed ? {
          id: guest.id, ageConfirmed: false,
        } : undefined);
        assert.deepEqual(await repository.accessibleGuestIds([guest.id, other.id]), new Set(allowed ? [guest.id] : []));
      }
      await checkAccess(true);
      assert.match(guest.id, /^[0-9a-f]{8}-[0-9a-f]{4}-7[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
      assert.ok(guest.createdAt instanceof Date);
      assert.deepEqual(guest.updatedAt, guest.createdAt);
      assert.equal(guest.deletedAt, null);
      assert.deepEqual(await repository.findById(guest.id), guest);
      assert.equal(await repository.findById(guest.id, "deleted"), undefined);
      assert.equal(await repository.restore(guest.id), undefined);

      const matchesGuest = eq(users.id, guest.id);
      const past = new Date("2000-01-01T00:00:00Z");
      await tx.update(users).set({ updatedAt: past }).where(matchesGuest);
      const [updated] = await tx.update(users).set({ isGuest: false }).where(matchesGuest).returning();
      assert.ok(updated);
      assert.equal(updated.isGuest, false);
      assert.deepEqual(updated.createdAt, guest.createdAt);
      assert.ok(updated.updatedAt > past);
      await checkAccess(false);
      await tx.update(users).set({ isGuest: true }).where(matchesGuest);

      const archived = await repository.delete(guest.id);
      await checkAccess(false);
      assert.ok(archived?.deletedAt instanceof Date);
      assert.deepEqual(archived.updatedAt, archived.deletedAt);
      assert.equal(await repository.findById(guest.id), undefined);
      assert.deepEqual(await repository.findById(guest.id, "deleted"), archived);
      assert.deepEqual(await repository.findById(guest.id, "all"), archived);
      assert.equal(await repository.delete(guest.id), undefined);
      assert.deepEqual(await tx.select().from(users).where(matchesGuest), [archived]);

      const restored = await repository.restore(guest.id);
      assert.ok(restored);
      assert.equal(restored.deletedAt, null);
      assert.deepEqual(await repository.findById(guest.id), restored);
      assert.equal(await repository.findById(guest.id, "deleted"), undefined);

      await checkAccess(true);
      await tx.update(users).set({ bannedUntil: sql`now() + interval '1 day'` }).where(matchesGuest);
      await checkAccess(false);
      await tx.update(users).set({ bannedUntil: past }).where(matchesGuest);
      await checkAccess(true);
      await tx.update(users).set({ bannedUntil: sql`'infinity'` }).where(matchesGuest);
      await checkAccess(false);
      await tx.update(users).set({ bannedUntil: null }).where(matchesGuest);

      await repository.delete(guest.id);
      assert.deepEqual(await repository.hardDelete(guest.id), { id: guest.id });
      assert.equal(await repository.findById(guest.id, "all"), undefined);
      assert.equal(await repository.hardDelete(guest.id), undefined);
      assert.deepEqual(await repository.findById(other.id), other);
      assert.deepEqual(await repository.hardDelete(other.id), { id: other.id });
      assert.equal(await repository.findById(other.id, "all"), undefined);
      throw rollback;
    }),
    (error) => error === rollback,
  );
});
