import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import type { TestContext } from "node:test";
import { matchReplySchema, matchViewSchema, type CountryRoom, type MatchView, type Mode, type PresenceGroup } from "@ollu/contracts";
import { confirmAge, connect, guest, startApi, startApiWithTargets } from "./presence-client.js";

export async function workers(context: TestContext, guestLimit?: number) {
  // Large synthetic queues share one loopback address across both workers.
  if (guestLimit) {
    const previous = process.env;
    process.env = { ...previous, GUEST_LIMIT: String(guestLimit) };
    context.after(() => { process.env = previous; });
  }
  const namespace = randomUUID();
  const first = await startApiWithTargets(context, namespace);
  return [first, await startApi(context, namespace)] as const;
}

export async function player(
  context: TestContext, url: string, origin: string, countryRoom: CountryRoom, mode: Mode = "text",
) {
  const cookie = `${await guest(url)}; ollu.origin=${origin}`;
  const response = await confirmAge(url, cookie);
  assert.equal(response.status, 200);
  return openTab(context, url, cookie, { countryRoom, mode });
}

export async function openTab(context: TestContext, url: string, cookie: string, group: PresenceGroup) {
  const socket = await connect(context, url, cookie);
  const views: MatchView[] = [];
  socket.on("match:probe", (reply: (active: boolean) => void) => reply(true));
  socket.on("match:view", (event) => views.push(matchViewSchema.parse(event)));
  await socket.timeout(3_000).emitWithAck("presence:resume", group);
  const command = async (input: unknown) =>
    matchReplySchema.parse(await socket.timeout(3_000).emitWithAck("match:command", input));

  async function wait<S extends MatchView["status"]>(status: S, after = -1, timeout = 3_000) {
    const find = () => views.find((view): view is Extract<MatchView, { status: S }> =>
      view.status === status && view.version > after);
    const deadline = Date.now() + timeout;
    while (!find() && Date.now() < deadline) await new Promise((resolve) => setTimeout(resolve, 10));
    const view = find();
    assert.ok(view, `Expected ${status} after version ${after}, saw ${views.map((view) => view.status).join(", ")}`);
    return view;
  }

  const start = (version = 0) => command({ action: "start", group, version });
  return { socket, cookie, group, views, command, start, wait };
}

export async function matchedPair(context: TestContext, mode: Mode) {
  const [first, second] = await workers(context);
  const owner = await player(context, first, "BR", "US", mode);
  const peer = await player(context, second, "US", "BR", mode);
  await Promise.all([owner.start(), peer.start()]);
  for (const guest of [owner, peer]) {
    const { attemptId } = await guest.wait("connecting");
    await guest.command({ action: "acknowledge", attemptId });
  }
  return Promise.all([owner, peer].map(async (guest) => {
    const { conversationId, pairId } = await guest.wait("matched");
    assert.ok(conversationId);
    const scope = { conversationId, pairId };
    return { ...guest, scope, url: second, alternateUrl: first };
  }));
}
