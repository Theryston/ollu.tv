import assert from "node:assert/strict";
import { test } from "node:test";
import { ResolveGuestService } from "../src/modules/guests/services/resolve-guest.service.js";
import { SignalsRepository } from "../src/modules/signals/signals.repository.js";
import { startApiInstance } from "./presence-client.js";
import { player, workers } from "./match-client.js";

const fingerprint = "abcdef0123456789abcdef0123456789";

test("sharing a fingerprint does not prevent a Match between distinct Guests", async (context) => {
  const [first, second] = await workers(context);
  const a = await player(context, first, "BR", "US");
  const b = await player(context, second, "US", "BR");
  for (const guest of [a, b]) {
    const reply = await guest.command({ action: "start", group: guest.group, version: 0, fingerprint });
    assert.ok(reply.ok);
    assert.ok(!JSON.stringify(reply).includes(fingerprint));
  }
  for (const guest of [a, b]) {
    const { attemptId } = await guest.wait("connecting");
    await guest.command({ action: "acknowledge", attemptId });
  }
  const matched = await a.wait("matched");
  assert.equal((await b.wait("matched")).conversationId, matched.conversationId);
  const next = await a.command({ action: "next", pairId: matched.pairId, fingerprint: null });
  assert.ok(next.ok && next.view.status === "searching");
});

test("signals are installation-specific and disappear exactly thirty days after Search", async (context) => {
  const previous = process.env;
  process.env = { ...previous, NODE_ENV: "test", LOCAL_TEST_ORIGINS: "true", LOCAL_GEOJS: "false" };
  context.after(() => { process.env = previous; });
  async function search() {
    const api = await startApiInstance(context);
    const a = await player(context, await api.getUrl(), "BR", "BR");
    const guest = await api.get(ResolveGuestService).execute({ cookie: a.cookie });
    assert.ok(guest);
    const reply = await a.command({ action: "start", group: a.group, version: 0, fingerprint });
    assert.ok(reply.ok && reply.view.status === "searching");
    const signals = api.get(SignalsRepository);
    const active = async (at?: number) => (await signals.active([guest.id], at)).get(guest.id);
    const ids = await active();
    assert.equal(ids?.length, 1);
    assert.ok(!ids.includes(fingerprint));
    const deadline = reply.view.startedAt + 30 * 86_400_000;
    assert.deepEqual(await active(deadline - 1), ids);
    assert.deepEqual(await active(deadline), []);
    return ids;
  }
  assert.notDeepEqual(await search(), await search());
});
