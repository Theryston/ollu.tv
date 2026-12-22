import assert from "node:assert/strict";
import { test } from "node:test";
import { io } from "socket.io-client";
import { connect, guest, nextEvent, startApi } from "./presence-client.js";

test("local Guest sessions and WebSockets accept localhost on the configured web port", async (context) => {
  const previous = process.env;
  process.env = {
    ...previous, NODE_ENV: "development", LOCAL_GEOJS: "false", API_HOST: "127.0.0.1", WEB_ORIGIN: "http://127.0.0.1:3410",
  };
  context.after(() => { process.env = previous; });
  const url = await startApi(context);
  const open = (origin: string) => fetch(new URL("/guest/session", url), {
    method: "POST", headers: { origin },
  });
  const origin = "http://localhost:3410";
  const response = await open(origin);
  assert.equal(response.status, 200);
  assert.equal(response.headers.get("access-control-allow-origin"), origin);
  assert.equal(response.headers.get("access-control-allow-credentials"), "true");
  const cookie = response.headers.get("set-cookie")?.split(";")[0];
  assert.ok(cookie);
  await connect(context, url, cookie, { origin });

  for (const other of ["http://localhost:3411", "https://localhost:3410", "http://localhost.example:3410"]) {
    const rejected = await open(other);
    assert.equal(rejected.status, 403);
    assert.equal(rejected.headers.get("access-control-allow-origin"), null);
  }
});

test("only the server-issued Guest cookie from an allowed origin grants socket access", async (context) => {
  const url = await startApi(context);
  const cookie = await guest(url);
  const userId = "0195bb2a-87ad-7138-bcf8-da5894394825";
  const rejected: Record<string, string>[] = [
    { Cookie: "" },
    { Cookie: `ollu.guest=${userId}` },
    { Cookie: cookie, Origin: "https://other.example" },
  ];
  for (const headers of rejected) {
    const socket = io(url, {
      auth: { userId, fingerprint: "browser" },
      transports: ["websocket"],
      extraHeaders: headers,
      reconnection: false,
    });
    context.after(() => { socket.disconnect(); });
    const error = await nextEvent(socket, "connect_error");
    assert.ok(error instanceof Error);
    assert.equal(error.message, "forbidden");
  }
});
