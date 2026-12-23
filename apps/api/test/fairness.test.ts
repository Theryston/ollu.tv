import assert from "node:assert/strict";
import { test } from "node:test";
import { setTimeout as delay } from "node:timers/promises";
import { player, workers } from "./match-client.js";

type Player = Awaited<ReturnType<typeof player>>;

async function queue(guest: Player) {
  const reply = await guest.start();
  assert.ok(reply.ok && reply.view.status === "searching");
  return reply.view;
}

async function draw(arrival: Player, candidates: Player[]) {
  const search = await queue(arrival);
  await arrival.wait("connecting", search.version);
  // A duplicate Start reports the existing search or reservation on either worker.
  const winners = (await Promise.all(candidates.map(async (guest) => {
    const result = await guest.start();
    assert.ok(result.ok);
    return result.view.status === "connecting" ? guest : undefined;
  }))).filter((guest) => guest !== undefined);
  assert.equal(winners.length, 1);
  return winners[0]!;
}

test("later Guests stay outside the oldest two-second draw and can still win in varied order", async (context) => {
  const [first, second] = await workers(context, 62);
  const draws = await Promise.all((["text", "voice", "video"] as const).map(async (mode) => {
    const candidates = await Promise.all(Array.from({ length: 15 }, (_, i) =>
      player(context, i % 2 ? first : second, "BR", "US", mode)));
    const arrivals = await Promise.all(Array.from({ length: 5 }, () => player(context, second, "US", "BR", mode)));
    const early = candidates.slice(0, 3);
    const late = candidates.slice(3);
    await Promise.all(early.map((guest) => queue(guest)));
    await delay(2_050);
    for (const guest of late) {
      await queue(guest);
      await delay(2);
    }
    const positions = [];
    for (const arrival of arrivals) {
      const winner = await draw(arrival, candidates);
      if (candidates.length > late.length) {
        assert.ok(early.includes(winner), "a later Guest displaced someone outside their window");
      } else {
        positions.push(candidates.indexOf(winner));
      }
      candidates.splice(candidates.indexOf(winner), 1);
    }
    return positions;
  }));
  // If the excluded Guests had lost the first two draws, every remaining
  // opportunity would now go to the oldest Guest in priority order.
  assert.ok(draws.flat().some((position) => position > 0), "only the oldest Guest ever won");
});

test("after two losses, eligible Guests get the next opportunities in arrival order", async (context) => {
  const [first, second] = await workers(context, 62);
  const candidates = await Promise.all(Array.from({ length: 10 }, (_, i) =>
    player(context, i % 2 ? first : second, "BR", "US")));
  for (const guest of candidates) {
    await queue(guest);
    await delay(2);
  }
  await Promise.all(candidates.map((guest) => guest.wait("searching")));
  for (let i = 0; i < 2; i++) {
    const winner = await draw(await player(context, second, "US", "BR"), candidates);
    candidates.splice(candidates.indexOf(winner), 1);
  }
  const newcomers: Player[] = [];
  while (candidates.length > 1) {
    const arrival = await player(context, first, "US", "BR");
    const newcomer = await player(context, second, "BR", "US");
    newcomers.push(newcomer);
    await queue(newcomer);
    const winner = await draw(arrival, [...candidates, ...newcomers]);
    assert.ok(winner === candidates.shift(), "the earliest twice-passed Guest lost priority");
  }
});
