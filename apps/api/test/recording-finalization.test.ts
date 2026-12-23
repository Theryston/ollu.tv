import { getDrizzleToken } from "@nestjs/drizzle";
import assert from "node:assert/strict";
import { randomUUID, randomUUIDv7 } from "node:crypto";
import { once } from "node:events";
import { createServer } from "node:http";
import { test } from "node:test";
import { setTimeout as delay } from "node:timers/promises";
import { createApplication } from "../src/application.js";
import { AppConfig } from "../src/config/config.module.js";
import { CallsRepository } from "../src/modules/calls/calls.repository.js";
import { LiveKit } from "../src/modules/calls/livekit.js";
import { AdvanceCallService } from "../src/modules/calls/services/advance-call.service.js";
import { ConversationsRepository } from "../src/modules/conversations/conversations.repository.js";
import type { Database } from "../src/modules/database/database.module.js";
import { AuthorizeConversationService } from "../src/modules/matchmaking/services/authorize-conversation.service.js";
import { UsersRepository } from "../src/modules/users/users.repository.js";

test("a late Egress upload remains pending across the old cutoff and a storage outage", async context => {
  const app = await createApplication({ logger: false });
  context.after(() => app.close());
  let roomName = "";
  let filename = "";
  let ending = true;
  let unavailable = true;
  const server = createServer((request, response) => {
    if (request.method === "HEAD") {
      response.writeHead(unavailable ? 503 : 200, { "Content-Length": 1234 }).end();
      return;
    }
    response.writeHead(200, { "Content-Type": "application/json" }).end(JSON.stringify({ items: [{
      roomName, roomId: "RM_late", egressId: "EG_late",
      status: ending ? "EGRESS_ENDING" : "EGRESS_COMPLETE",
      fileResults: ending ? [] : [{ filename, size: "1234" }],
    }] }));
  });
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  context.after(() => { server.close(); });
  const address = server.address();
  assert.ok(address && typeof address !== "string");
  const provider = new LiveKit(new AppConfig({
    DATABASE_URL: process.env.DATABASE_URL,
    LIVEKIT_URL: `ws://127.0.0.1:${address.port}`, S3_ENDPOINT: `http://127.0.0.1:${address.port}`,
  }));
  context.after(() => provider.onModuleDestroy());
  const db = app.get<Database>(getDrizzleToken());
  const rollback = new Error("Roll back the test transaction");
  await assert.rejects(db.transaction(async tx => {
    const history = new ConversationsRepository(tx);
    const guests = new UsersRepository(tx);
    const calls = new CallsRepository(tx);
    const worker = new AdvanceCallService(app.get(AuthorizeConversationService), calls, provider);
    const first = await guests.create({ isGuest: true, guestTokenHash: randomUUID() });
    const second = await guests.create({ isGuest: true, guestTokenHash: randomUUID() });
    const conversation = {
      id: randomUUIDv7(), firstGuestId: first.id, secondGuestId: second.id, mode: "voice" as const,
      startedAt: new Date(Date.now() - 100_000),
    };
    await history.record(conversation);
    const namespace = randomUUID();
    const call = await calls.claim({
      namespace, actor: { id: first.id, tab: "a" }, peerTab: "b", peerPairId: randomUUID(),
      scope: { conversationId: conversation.id, pairId: randomUUID() },
    });
    assert.ok(call);
    roomName = call.id;
    filename = call.objectKey;
    const [firstLease] = await calls.lease(namespace);
    await calls.advance(firstLease!, {
      status: "finalizing", roomSid: "RM_late", egressId: "EG_late", retiredAt: new Date(Date.now() - 80_000),
    }, {});
    await history.record({ ...conversation, endedAt: new Date(), endReason: "next" });
    async function reconcile() {
      const [pending] = await calls.lease(namespace);
      assert.ok(pending);
      await worker.execute(pending);
      return calls.current(call!.id, conversation.id);
    }
    assert.equal((await reconcile())?.status, "finalizing");
    assert.deepEqual(await calls.lease(namespace), []);
    ending = false;
    await delay(1100);
    assert.equal((await reconcile())?.status, "finalizing");
    unavailable = false;
    await delay(2100);
    const final = await reconcile();
    assert.equal(final?.status, "complete");
    assert.equal(final.objectKey, filename);
    assert.deepEqual(await calls.lease(namespace), []);
    throw rollback;
  }), error => error === rollback);
});
