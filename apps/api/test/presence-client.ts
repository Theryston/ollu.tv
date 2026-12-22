import assert from "node:assert/strict";
import { fork } from "node:child_process";
import { once } from "node:events";
import { randomUUID } from "node:crypto";
import type { TestContext } from "node:test";
import { presenceViewSchema } from "@ollu/contracts";
import { io, type Socket } from "socket.io-client";
import { createApplication } from "../src/application.js";

export async function startWorker(context: TestContext, namespace: string) {
  const worker = fork(new URL("./presence-worker.ts", import.meta.url), {
    env: { ...process.env, PRESENCE_NAMESPACE: namespace, NODE_ENV: "test", LOCAL_TEST_ORIGINS: "true" },
  });
  context.after(() => { worker.kill(); });
  const [url] = await once(worker, "message", { signal: AbortSignal.timeout(15_000) });
  assert.ok(typeof url === "string");
  return { url, worker };
}

export async function startApiInstance(context: TestContext, namespace: string = randomUUID()) {
  const original = process.env.PRESENCE_NAMESPACE;
  process.env.PRESENCE_NAMESPACE = namespace;
  context.after(() => {
    if (original === undefined) delete process.env.PRESENCE_NAMESPACE;
    else process.env.PRESENCE_NAMESPACE = original;
  });
  const app = await createApplication({ logger: false });
  await app.listen(0, "127.0.0.1");
  context.after(() => app.close());
  return app;
}

export async function startApi(context: TestContext, namespace?: string) {
  return (await startApiInstance(context, namespace)).getUrl();
}

// Keep Brazil and the US available in selection tests without adding anyone
// to the groups under observation (Brazil Text/Voice and US Video).
export async function startApiWithTargets(context: TestContext, namespace?: string) {
  const previous = process.env;
  process.env = { ...previous, NODE_ENV: "test", LOCAL_GEOJS: "false", LOCAL_TEST_ORIGINS: "true" };
  context.after(() => { process.env = previous; });
  const url = await startApi(context, namespace);
  for (const country of ["BR", "US"]) {
    const visitor = await connect(context, url, `${await guest(url)}; ollu.origin=${country}`);
    visitor.emit("presence:resume", { countryRoom: "BR", mode: "video" });
    await nextActivity(visitor);
  }
  return url;
}

export function confirmAge(url: string, cookie: string, body: unknown = { ageConfirmed: true }) {
  return fetch(new URL("/guest/confirm-age", url), {
    method: "POST",
    headers: { cookie, "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
}

export async function guest(url: string) {
  const response = await fetch(new URL("/guest/session", url), { method: "POST" });
  assert.equal(response.status, 200);
  assert.deepEqual(await response.json(), { status: "ready", ageConfirmed: false });
  const cookie = response.headers.get("set-cookie");
  assert.ok(cookie && cookie.includes("HttpOnly"));
  return cookie.split(";")[0]!;
}

export function nextEvent(socket: Socket, name = "presence:view", timeout = 5_000) {
  return new Promise<unknown>((resolve, reject) => {
    function receive(event: unknown) {
      clearTimeout(timer);
      resolve(event);
    }
    const timer = setTimeout(() => {
      socket.off(name, receive);
      reject(new Error(`No ${name} received within ${timeout}ms`));
    }, timeout);
    socket.once(name, receive);
  });
}

export function activity(message: unknown) {
  const { group, online, countries, origin } = presenceViewSchema.parse(message);
  return { group, online, countries, origin };
}

export async function nextActivity(socket: Socket) {
  return activity(await nextEvent(socket));
}

export async function connect(
  context: TestContext, url: string, cookie: string, headers: Record<string, string> = {},
) {
  const socket = io(url, {
    transports: ["websocket"],
    extraHeaders: { ...headers, Cookie: cookie },
    reconnection: false,
  });
  context.after(() => { socket.disconnect(); });
  await nextEvent(socket, "connect");
  return socket;
}
