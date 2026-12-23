import assert from "node:assert/strict";
import { once } from "node:events";
import { existsSync } from "node:fs";
import { createServer } from "node:http";
import { holdPath } from "./recorder-hold.js";

assert.equal(process.env.NODE_ENV, "test");
// Only the acceptance server can withhold a real recorder response. A hold
// belongs to one physical room, leaving concurrent calls and services alone.
const proxy = createServer(async (req, res) => {
  const url = new URL(req.url ?? "/", "http://127.0.0.1");
  const room = url.searchParams.get("room");
  if (req.method === "HEAD" && url.pathname === "/ready" && room && !existsSync(holdPath(room))) {
    try {
      const actual = await fetch(`http://127.0.0.1:17883/ready${url.search}`, {
        method: "HEAD", signal: AbortSignal.timeout(750),
      });
      res.writeHead(actual.status).end();
      return;
    } catch {
      // An absent recorder also fails closed.
    }
  }
  res.writeHead(503).end();
});
proxy.listen(0, "127.0.0.1");
await once(proxy, "listening");
const address = proxy.address();
assert.ok(address && typeof address !== "string");
process.env.LIVEKIT_RECORDER_URL = `http://127.0.0.1:${address.port}`;
proxy.unref();
await import("../src/main.js");
