import { getDrizzleToken } from "@nestjs/drizzle";
import { eq, sql } from "drizzle-orm";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { test, type TestContext } from "node:test";
import type { Database } from "../src/modules/database/database.module.js";
import { tokenHash } from "../src/modules/guests/services/resolve-guest.service.js";
import { UsersRepository } from "../src/modules/users/users.repository.js";
import { users } from "../src/modules/users/users.schema.js";
import { openTab, player } from "./match-client.js";
import { nextEvent, startApiInstance, startApiWithTargets } from "./presence-client.js";

async function participants(context: TestContext) {
  const namespace = randomUUID();
  const first = await startApiWithTargets(context, namespace);
  const app = await startApiInstance(context, namespace);
  const second = await app.getUrl();
  const guest = await player(context, first, "BR", "US", "voice");
  const otherTab = await openTab(context, second, guest.cookie, guest.group);
  const peer = await player(context, second, "US", "BR", "voice");
  const repository = app.get(UsersRepository);
  const subject = await repository.accessibleGuest(tokenHash(guest.cookie.split(";")[0]!.split("=")[1]!));
  assert.ok(subject);
  const { id } = subject;
  const cleanup = () => repository.hardDelete(id);
  async function ban() {
    await app.get<Database>(getDrizzleToken()).update(users)
      .set({ bannedUntil: sql`'infinity'` }).where(eq(users.id, id));
  }
  const archive = () => repository.delete(id);
  const denied = async () => Promise.all([guest, otherTab].map(async ({ socket }) => {
    const [error, reason] = await Promise.all([
      nextEvent(socket, "presence:error", 2_000), nextEvent(socket, "disconnect", 2_000),
    ]);
    assert.deepEqual(error, { reason: "forbidden" });
    assert.equal(reason, "io server disconnect");
  }));
  await Promise.all([guest.start(), peer.start()]);
  const [one, two] = await Promise.all([guest.wait("connecting"), peer.wait("connecting")]);
  return { first, guest, otherTab, peer, one, two, ban, archive, denied, cleanup };
}

test("a Ban ends a reservation on both workers even when neither Guest sends a command", async (context) => {
  const { first, guest, peer, two, ban, denied, cleanup } = await participants(context);
  try {
    const closed = denied();
    await ban();
    const [, restored] = await Promise.all([closed, peer.wait("searching", two.version, 2_000)]);
    assert.equal(restored.searchId, two.searchId);
    assert.equal(restored.startedAt, two.startedAt);
    assert.deepEqual(await peer.command({ action: "acknowledge", attemptId: two.attemptId }),
      { ok: false, reason: "stale" });
    assert.ok(!peer.views.some((view) => "partner" in view));
    const session = await fetch(new URL("/guest/session", first), { method: "POST", headers: { cookie: guest.cookie } });
    assert.equal(session.status, 403);
  } finally {
    await cleanup();
  }
});

test("archiving a matched Guest during recovery ends the pair without disclosing why", async (context) => {
  const { guest, otherTab, peer, one, two, archive, cleanup } = await participants(context);
  try {
    await Promise.all([
      guest.command({ action: "acknowledge", attemptId: one.attemptId }),
      peer.command({ action: "acknowledge", attemptId: two.attemptId }),
    ]);
    const pair = await peer.wait("matched");
    otherTab.socket.disconnect();
    guest.socket.disconnect();
    const paused = await peer.wait("reconnecting");
    await archive();
    const left = await peer.wait("departed", paused.version, 2_000);
    assert.deepEqual(left, {
      status: "departed", version: paused.version + 1, controls: true, group: peer.group, pairId: pair.pairId,
    });
    assert.deepEqual(await peer.command({ action: "next", pairId: pair.pairId }), { ok: false, reason: "stale" });
  } finally {
    await cleanup();
  }
});

for (const action of ["cancel", "leave"] as const) {
  test(`a banned controller cannot use a late ${action} before the next access check`, async (context) => {
    const { guest, peer, one, two, ban, denied, cleanup } = await participants(context);
    try {
      if (action === "leave") {
        await Promise.all([
          guest.command({ action: "acknowledge", attemptId: one.attemptId }),
          peer.command({ action: "acknowledge", attemptId: two.attemptId }),
        ]);
        await peer.wait("matched");
      }
      const command = action === "leave"
        ? { action, pairId: (await guest.wait("matched")).pairId }
        : { action, searchId: one.searchId };
      const closed = denied();
      await ban();
      const [accepted] = await Promise.all([
        guest.command(command).then((reply) => reply.ok, () => false), closed,
      ]);
      assert.equal(accepted, false);
      if (action === "leave") {
        const left = await peer.wait("departed");
        assert.deepEqual(Object.keys(left).sort(), ["controls", "group", "pairId", "status", "version"]);
        assert.ok(!peer.views.some((view) => view.status === "reconnecting"));
      } else {
        assert.equal((await peer.wait("searching", two.version)).startedAt, two.startedAt);
      }
    } finally {
      await cleanup();
    }
  });
}

test("a Ban between acknowledgments prevents disclosure and revokes even an already released reservation", async (context) => {
  const { guest, peer, one, two, ban, denied, cleanup } = await participants(context);
  try {
    await guest.command({ action: "acknowledge", attemptId: one.attemptId });
    const closed = denied();
    await ban();
    const [late] = await Promise.all([
      peer.command({ action: "acknowledge", attemptId: two.attemptId }), closed,
    ]);
    assert.deepEqual(late, { ok: false, reason: "stale" });
    assert.equal((await peer.wait("searching", two.version)).startedAt, two.startedAt);
    assert.ok(!peer.views.some((view) => "partner" in view));
  } finally {
    await cleanup();
  }
});
