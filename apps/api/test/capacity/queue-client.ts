import assert from "node:assert/strict";
import { setTimeout as delay } from "node:timers/promises";
import {
  matchReplySchema, matchViewSchema, presenceRevisionSchema,
  type CountryRoom, type MatchCommand, type MatchView, type PresenceGroup,
} from "@ollu/contracts";
import { io } from "socket.io-client";
import { guest, nextEvent } from "../presence-client.js";

export type Client = Awaited<ReturnType<typeof join>>;
type Frame = MatchView & { at: number };
type Status = MatchView["status"];

export async function until(ready: () => boolean, description: string, timeout = 10_000) {
  const deadline = performance.now() + timeout;
  while (!ready()) {
    assert.ok(performance.now() < deadline, description);
    await delay(10);
  }
}

export async function join(url: string, origin: CountryRoom, group: PresenceGroup) {
  const cookie = await guest(url);
  const confirmed = await fetch(new URL("/guest/confirm-age", url), {
    method: "POST", headers: { cookie, "content-type": "application/json" },
    body: JSON.stringify({ ageConfirmed: true }),
  });
  assert.equal(confirmed.status, 200);
  assert.deepEqual(await confirmed.json(), { status: "ready", ageConfirmed: true });

  const frames: Frame[] = [];
  const client = {
    origin, group, cookie, frames, command, start, wait, reconnect, expectView,
    socket: tab(url), automatic: true, sent: 0, resumeId: "", acknowledgments: [] as Promise<void>[],
  };
  await open();
  return client;

  function tab(endpoint: string) {
    const socket = io(endpoint, {
      autoConnect: false, transports: ["websocket"], reconnection: false,
      extraHeaders: { Cookie: `${cookie}; ollu.origin=${origin}` },
    });
    socket.on("presence:error", () => assert.fail("Presence rejected"));
    socket.on("match:probe", (reply: (active: boolean) => void) => reply(true));
    socket.on("match:view", (event: unknown) => {
      const at = performance.now();
      const view = matchViewSchema.parse(event);
      if ("group" in view) assert.deepEqual(view.group, group);
      if ("partner" in view) {
        assert.equal(view.partner.simulated, undefined);
        assert.equal(view.partner.country, group.countryRoom);
        assert.notEqual(view.partner.country, origin, "Self or domestic match in an international pool");
      }
      frames.push({ ...view, at });
      if (view.status === "connecting" && view.controls && client.automatic) {
        client.acknowledgments.push(command({ action: "acknowledge", attemptId: view.attemptId })
          .then((reply) => { assert.ok(reply.ok, reply.ok ? "" : reply.reason); }));
      }
    });
    return socket;
  }

  async function open() {
    const connected = nextEvent(client.socket, "connect");
    client.socket.connect();
    await connected;
    presenceRevisionSchema.parse(await client.socket.timeout(5_000).emitWithAck("presence:resume", group));
  }

  async function command(input: MatchCommand) {
    const result = await client.socket.timeout(5_000).emitWithAck("match:command", input);
    const reply = matchReplySchema.parse(result);
    if (reply.ok && reply.resumeId) client.resumeId = reply.resumeId;
    return reply;
  }

  async function expectView<S extends Status>(input: MatchCommand, status: S) {
    const result = await command(input);
    assert.ok(result.ok, result.ok ? "" : `${input.action} failed with ${result.reason}`);
    const { view } = result;
    assert.ok(isStatus(view, status), `Expected ${status} after ${input.action}, received ${view.status}`);
    return view;
  }

  async function reconnect<S extends "searching" | "matched">(endpoint: string, status: S) {
    client.socket = tab(endpoint);
    await open();
    return expectView({ action: "resume", resumeId: client.resumeId }, status);
  }

  function start(version = 0) {
    client.sent = performance.now();
    return expectView({ action: "start", version, group }, "searching");
  }

  async function wait<S extends Status>(status: S, after = -1, timeout?: number) {
    const find = () => frames.find((frame): frame is Extract<Frame, { status: S }> =>
      isStatus(frame, status) && frame.version > after);
    await until(() => !!find(), `Expected ${status} after revision ${after}`, timeout);
    return find()!;
  }
}

function isStatus<S extends Status>(view: MatchView, status: S): view is Extract<MatchView, { status: S }> {
  return view.status === status;
}
