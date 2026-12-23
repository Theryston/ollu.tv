import { getDrizzleToken } from "@nestjs/drizzle";
import { eq, or, sql } from "drizzle-orm";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { test, type TestContext } from "node:test";
import { ConversationsRepository } from "../src/modules/conversations/conversations.repository.js";
import { conversations } from "../src/modules/conversations/conversations.schema.js";
import type { Database } from "../src/modules/database/database.module.js";
import { tokenHash } from "../src/modules/guests/services/resolve-guest.service.js";
import { AuthorizeConversationService } from "../src/modules/matchmaking/services/authorize-conversation.service.js";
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
  const cleanup = () => repository.delete(id);
  const history = app.get(ConversationsRepository);
  const partner = await repository.accessibleGuest(tokenHash(peer.cookie.split(";")[0]!.split("=")[1]!));
  assert.ok(partner);
  const ids = [id, partner.id].sort();
  const stored = () => app.get<Database>(getDrizzleToken()).select({ id: conversations.id }).from(conversations)
    .where(or(eq(conversations.firstGuestId, id), eq(conversations.secondGuestId, id)));
  const authorize = app.get(AuthorizeConversationService);
  const actor = (tab: string) => ({ id, tab });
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
  return {
    first, guest, otherTab, peer, one, two, ban, archive, denied, cleanup,
    history, stored, ids, authorize, actor, partnerId: partner.id,
  };
}

test("only a confirmed Match creates one private Conversation across workers and simultaneous exits", async (context) => {
  const { guest, otherTab, peer, one, two, history, ids, stored, authorize, actor } = await participants(context);
  const before = Date.now();
  const confirm = { action: "acknowledge", attemptId: two.attemptId };
  await guest.command({ action: "acknowledge", attemptId: one.attemptId });
  assert.deepEqual(await stored(), []);
  const replies = await Promise.all([peer.command(confirm), peer.command(confirm)]);
  assert.equal(replies.filter((reply) => reply.ok).length, 1);
  const [owner, partner] = await Promise.all([guest.wait("matched"), peer.wait("matched")]);
  assert.ok(owner.conversationId);
  const open = await history.findById(owner.conversationId);
  assert.ok(open);
  assert.deepEqual([open.firstGuestId, open.secondGuestId].sort(), ids);
  assert.equal(open.mode, "voice");
  assert.ok(open.startedAt.getTime() >= before && open.startedAt.getTime() <= Date.now());
  assert.equal(open.endedAt, null);
  const moved = await otherTab.command({ action: "transfer", version: owner.version });
  assert.ok(moved.ok && moved.view.status === "matched");
  assert.notEqual(moved.view.pairId, owner.pairId);
  assert.equal(moved.view.conversationId, open.id);
  assert.deepEqual(await guest.command({ action: "leave", pairId: owner.pairId }), { ok: false, reason: "stale" });
  const [next] = await Promise.all([
    otherTab.command({ action: "next", pairId: moved.view.pairId }),
    peer.command({ action: "leave", pairId: partner.pairId }),
  ]);
  const closed = await history.findById(open.id);
  assert.ok(closed?.endedAt && closed.endedAt >= open.startedAt);
  assert.equal(closed.endReason, next.ok ? "next" : "leave");
  assert.equal(closed.id, partner.conversationId);
  assert.deepEqual(await stored(), [{ id: open.id }]);
  assert.equal(await authorize.execute(actor(otherTab.socket.id!), {
    conversationId: closed.id, pairId: moved.view.pairId,
  }), undefined);
});

test("a Conversation accepts only its current controller while both Guests still have access", async (context) => {
  let cleanup: (() => Promise<unknown>) | undefined = undefined;
  // Register before participants installs its API shutdown hooks.
  context.after(async () => { await cleanup?.(); });
  const participantsInMatch = await participants(context);
  cleanup = participantsInMatch.cleanup;
  const { guest, otherTab, peer, one, two, authorize, actor, partnerId, ban } = participantsInMatch;
  await Promise.all([
    guest.command({ action: "acknowledge", attemptId: one.attemptId }),
    peer.command({ action: "acknowledge", attemptId: two.attemptId }),
  ]);
  const pair = await guest.wait("matched");
  assert.ok(pair.conversationId);
  const scope = { conversationId: pair.conversationId, pairId: pair.pairId };
  const owner = actor(guest.socket.id!);
  const observer = actor(otherTab.socket.id!);
  const allowed = {
    conversationId: pair.conversationId, mode: "voice", peerId: partnerId,
    peerTab: peer.socket.id, peerPairId: (await peer.wait("matched")).pairId,
  };
  assert.deepEqual(await authorize.execute(owner, scope), allowed);
  assert.equal(await authorize.execute(observer, scope), undefined);
  assert.equal(await authorize.execute({ ...owner, id: randomUUID() }, scope), undefined);
  assert.equal(await authorize.execute(owner, { ...scope, conversationId: randomUUID() }), undefined);
  const transfer = await otherTab.command({ action: "transfer", version: pair.version });
  assert.ok(transfer.ok && transfer.view.status === "matched");
  const current = { ...scope, pairId: transfer.view.pairId };
  assert.equal(await authorize.execute(owner, current), undefined);
  assert.equal(await authorize.execute(observer, scope), undefined);
  assert.deepEqual(await authorize.execute(observer, current), allowed);
  await ban();
  assert.equal(await authorize.execute(observer, current), undefined);
});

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
  const { guest, otherTab, peer, one, two, archive, cleanup, history } = await participants(context);
  try {
    await Promise.all([
      guest.command({ action: "acknowledge", attemptId: one.attemptId }),
      peer.command({ action: "acknowledge", attemptId: two.attemptId }),
    ]);
    const pair = await peer.wait("matched");
    otherTab.socket.disconnect();
    guest.socket.disconnect();
    const paused = await peer.wait("reconnecting");
    assert.ok(pair.conversationId);
    assert.equal(paused.conversationId, pair.conversationId);
    assert.equal((await history.findById(pair.conversationId))?.endedAt, null);
    await archive();
    const left = await peer.wait("departed", paused.version, 2_000);
    assert.deepEqual(left, {
      status: "departed", version: paused.version + 1, controls: true, group: peer.group, pairId: pair.pairId,
    });
    const id = pair.conversationId;
    await context.waitFor(async () => assert.equal((await history.findById(id))?.endReason, "access-lost"));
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
  const { guest, peer, one, two, ban, denied, cleanup, stored } = await participants(context);
  try {
    await guest.command({ action: "acknowledge", attemptId: one.attemptId });
    const closed = denied();
    await ban();
    const [late] = await Promise.all([
      peer.command({ action: "acknowledge", attemptId: two.attemptId }), closed,
    ]);
    assert.deepEqual(late, { ok: false, reason: "stale" });
    assert.deepEqual(await stored(), []);
    assert.equal((await peer.wait("searching", two.version)).startedAt, two.startedAt);
    assert.ok(!peer.views.some((view) => "partner" in view));
  } finally {
    await cleanup();
  }
});
