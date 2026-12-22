import assert from "node:assert/strict";
import { test } from "node:test";
import { io } from "socket.io-client";
import { guest, nextEvent, startApi } from "./presence-client.js";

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
