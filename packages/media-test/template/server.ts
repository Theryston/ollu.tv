import { readFileSync } from "node:fs";
import { createServer } from "node:http";
import { stripTypeScriptTypes } from "node:module";

const html = readFileSync("index.html");
const client = readFileSync("/livekit.js");
const recorder = stripTypeScriptTypes(readFileSync("room.ts", "utf8"));
const playout = stripTypeScriptTypes(readFileSync("playout.ts", "utf8"));
const assets = new Map([["/livekit.js", client], ["/room.js", Buffer.from(recorder)], ["/playout.ts", Buffer.from(playout)]]);
const rooms = new Map<string, { time: number; tracks: string[] }>();
const expiry = 1_500;

setInterval(() => {
  for (const [sid, state] of rooms) {
    if (Date.now() - state.time >= expiry) rooms.delete(sid);
  }
}, expiry);

// Only the Egress container shares this loopback interface. Never log URLs,
// which include a token when Egress fetches the template.
createServer((request, response) => {
  const { pathname, searchParams } = new URL(request.url ?? "/", "http://localhost");
  response.setHeader("Referrer-Policy", "no-referrer");
  response.setHeader("Cache-Control", "no-store");
  if (pathname === "/" && request.method === "GET") {
    response.writeHead(200, { "Content-Type": "text/html" }).end(html);
  } else if (assets.has(pathname)) {
    response.writeHead(200, { "Content-Type": "text/javascript" }).end(assets.get(pathname));
  } else if (pathname === "/playing" && request.method === "POST" && searchParams.has("room")) {
    rooms.set(searchParams.get("room")!, { time: Date.now(), tracks: searchParams.getAll("track") });
    response.writeHead(204).end();
  } else {
    response.writeHead(404).end();
  }
}).listen(8080, "127.0.0.1");

// The API can check a room or a set of exact track SIDs, but cannot report playback.
createServer((request, response) => {
  const { pathname, searchParams } = new URL(request.url ?? "/", "http://localhost");
  const state = rooms.get(searchParams.get("room") ?? "");
  const ready = request.method === "HEAD" && pathname === "/ready" &&
    state && Date.now() - state.time < expiry &&
    searchParams.getAll("track").every(sid => state.tracks.includes(sid));
  response.writeHead(ready ? 204 : 503, { "Cache-Control": "no-store" }).end();
}).listen(8081);
