import assert from "node:assert/strict";
import { test } from "node:test";
import { Playout } from "./template/playout.ts";

test("a regular room heartbeat drops stalled players while silent audio and advancing black frames remain ready", () => {
  const silent = new Playout(1);
  const frozenAudio = new Playout(1);
  const lostPackets = new Playout(1);
  const black = new Playout(12);
  const frozenCamera = new Playout(12);
  for (let frame = 1; frame <= 12; frame++) {
    for (const video of [black, frozenCamera]) video.advance(frame * 33, frame / 30);
    if (frame === 11) assert.equal(black.ready(363), false);
  }
  for (let tick = 1; tick <= 10; tick++) {
    const now = tick * 250 + 400;
    silent.advance(now, tick / 4, tick * 12);
    frozenAudio.advance(now, 0.25, tick * 12);
    lostPackets.advance(now, tick / 4, 12);
    black.advance(now, now / 1000);
    assert.equal(silent.ready(now), true);
    assert.equal(black.ready(now), true);
    for (const track of [frozenAudio, lostPackets, frozenCamera]) {
      if (tick === 1) assert.equal(track.ready(now), true);
      if (tick >= 6) assert.equal(track.ready(now), false);
    }
  }
});
