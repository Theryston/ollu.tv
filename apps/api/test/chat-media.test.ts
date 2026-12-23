import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { test } from "node:test";
import sharp from "sharp";
import { inspectPhoto } from "../src/modules/chat/photo.js";
import { inspectVideo } from "../src/modules/chat/video.js";

test("browser photos beyond JPEG, PNG and WebP can be shared and previewed", async () => {
  const source = sharp({ create: { width: 20, height: 14, channels: 3, background: "blue" } });
  for (const data of [await source.clone().gif().toBuffer(), await source.clone().avif().toBuffer()]) {
    const media = await inspectPhoto(data, true);
    assert.ok(media, "Valid photo was rejected");
    assert.ok(media.preview);
    assert.deepEqual(media.data, data);
  }
});

test("animations keep their frames and active documents never pass through as photos", async () => {
  const source = sharp(Buffer.concat([Buffer.alloc(16 * 16 * 3), Buffer.alloc(16 * 16 * 3, 255)]), {
    raw: { width: 16, height: 32, channels: 3, pageHeight: 16 },
  });
  for (const data of [await source.clone().gif().toBuffer(), await source.clone().webp().toBuffer()]) {
    const media = await inspectPhoto(data, true);
    assert.ok(media?.preview);
    assert.equal((await sharp(media.data).metadata()).pages, 2);
  }
  assert.equal(await inspectPhoto(Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="16" height="16"/>'), true), undefined);
});

test("a QuickTime video is accepted and previewed", async () => {
  const clip = execFileSync("ffmpeg", [
    "-v", "error", "-f", "lavfi", "-i", "color=c=blue:size=96x64:rate=10", "-t", "1",
    "-c:v", "libx264", "-threads", "1", "-movflags", "frag_keyframe+empty_moov", "-f", "mov", "pipe:1",
  ]);
  const media = await inspectVideo(clip, true);
  assert.ok(media, "Valid QuickTime video was rejected");
  assert.equal(media.type, "video/mp4");
  assert.ok(media.preview);
});
