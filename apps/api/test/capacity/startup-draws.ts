// A cold start needs its own disposable data stores. Run separately from the shared API suite.
import assert from "node:assert/strict";
import { setTimeout as delay } from "node:timers/promises";
import { startLab } from "./fixture.js";
import { join, until, type Client } from "./queue-client.js";

async function firstDraws() {
  const [first, second] = await startLab();
  const clients: Client[] = [];
  const positions: number[] = [];
  try {
    for (const target of ["US", "PT", "JP"] as const) {
      for (const mode of ["text", "voice", "video"] as const) {
        const group = { countryRoom: target, mode };
        const candidates = await Promise.all(Array.from({ length: 10 }, () => join(first.url, "BR", group)));
        const arrival = await join(second.url, target, { countryRoom: "BR", mode });
        clients.push(...candidates, arrival);
        const entries = [];
        for (const guest of candidates) {
          entries.push((await guest.start()).startedAt);
          await delay(3);
        }
        assert.equal(new Set(entries).size, candidates.length);
        assert.ok(entries.at(-1)! - entries[0]! < 2_000);
        await arrival.start();
        await arrival.wait("matched");
        const winner = () => candidates.findIndex((p) => p.frames.at(-1)?.status === "matched");
        await until(() => winner() >= 0, "No candidate confirmed");
        positions.push(winner());
      }
    }
    return positions;
  } finally {
    for (const p of clients) p.socket.disconnect();
    first.worker.kill();
    second.worker.kill();
  }
}

const first = await firstDraws();
const second = await firstDraws();
console.log({ first, second });
// Compare nine independent pools so a legitimate repeated winner is harmless.
assert.notDeepEqual(first, second, "Two fresh installations replayed every draw");
