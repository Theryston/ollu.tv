import assert from "node:assert/strict";
import { test } from "node:test";
import { Playout } from "./template/playout.ts";

test("a new track signals readiness immediately once the full warmup has advanced", () => {
  const video = new Playout(12);
  for (let frame = 0; frame < 11; frame++) {
    assert.equal(video.advance(frame * 33, frame / 30), false);
  }
  assert.equal(video.advance(360, 10 / 30), false);
  assert.equal(video.advance(370, 11 / 30), true);
  assert.equal(video.advance(400, 12 / 30), false);
  assert.equal(video.advance(1500, 13 / 30), false);
  assert.equal(video.ready(1500), false);

  const audio = new Playout(1);
  assert.equal(audio.advance(100, 0.1, 2), true);
  assert.equal(audio.advance(200, 0.2, 2), false);
  assert.equal(audio.advance(1300, 1.3, 3), true);
});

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
