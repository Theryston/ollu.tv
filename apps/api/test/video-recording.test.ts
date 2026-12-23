import { DeleteObjectCommand, GetObjectCommand, PutObjectCommand, S3Client } from "@aws-sdk/client-s3";
import { getDrizzleToken } from "@nestjs/drizzle";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { randomUUID, randomUUIDv7 } from "node:crypto";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { createApplication } from "../src/application.js";
import { AppConfig } from "../src/config/config.module.js";
import { CallsRepository } from "../src/modules/calls/calls.repository.js";
import { FinalizeVideoService } from "../src/modules/calls/services/finalize-video.service.js";
import { VideoStorage } from "../src/modules/calls/video-storage.js";
import { ConversationsRepository } from "../src/modules/conversations/conversations.repository.js";
import type { Database } from "../src/modules/database/database.module.js";
import { UsersRepository } from "../src/modules/users/users.repository.js";

test("one private HD recording preserves both portions after rotating rooms, even after a late result", async context => {
  for (const key of Object.keys(process.env)) if (key.startsWith("S3_")) delete process.env[key];
  const app = await createApplication({ logger: false });
  context.after(() => app.close());
  const db = app.get<Database>(getDrizzleToken());
  const config = app.get(AppConfig).storage;
  const storage = new S3Client(config);
  const dir = await mkdtemp(join(tmpdir(), "ollu-archive-test-"));
  const keys: string[] = [];
  context.after(async () => {
    await rm(dir, { recursive: true, force: true });
    for (const Key of keys) await storage.send(new DeleteObjectCommand({ Bucket: config.bucket, Key }));
    storage.destroy();
  });
  const rollback = new Error("Roll back this synthetic Conversation");
  await assert.rejects(db.transaction(async tx => {
    const history = new ConversationsRepository(tx);
    const guests = new UsersRepository(tx);
    const calls = new CallsRepository(tx);
    const finalize = new FinalizeVideoService(calls, app.get(VideoStorage));
    const first = await guests.create({ isGuest: true, guestTokenHash: randomUUID() });
    const second = await guests.create({ isGuest: true, guestTokenHash: randomUUID() });
    const conversation = {
      id: randomUUIDv7(), firstGuestId: first.id, secondGuestId: second.id, mode: "video" as const, startedAt: new Date(),
    };
    const namespace = randomUUID();
    await history.record(conversation);
    async function portion(color: string, hz: number) {
      const call = await calls.claim({
        namespace, actor: { id: first.id, tab: "a" }, peerTab: "b", peerPairId: randomUUID(),
        scope: { conversationId: conversation.id, pairId: randomUUID() },
      });
      assert.ok(call);
      const path = join(dir, color + ".mp4");
      execFileSync("ffmpeg", [
        "-v", "error", "-f", "lavfi", "-i", `color=${color}:size=1280x720:rate=30:d=1`,
        "-f", "lavfi", "-i", `sine=f=${hz}:duration=1`, "-c:v", "libx264", "-preset", "ultrafast", "-c:a", "aac", path,
      ]);
      keys.push(call.objectKey);
      await storage.send(new PutObjectCommand({ Bucket: config.bucket, Key: call.objectKey, Body: await readFile(path) }));
      return call;
    }
    const opening = await portion("red", 440);
    await calls.finish(opening.id, "incomplete");
    await finalize.execute(namespace);
    assert.equal((await calls.video(conversation.id))?.objectKey, null);
    const resumed = await portion("blue", 880);
    await history.record({ ...conversation, endedAt: new Date(), endReason: "leave" });
    await finalize.execute(namespace);
    assert.equal((await calls.video(conversation.id))?.objectKey, null);
    await calls.finish(resumed.id, "complete");
    // An earlier worker put the final object but lost the COMMIT response.
    const pending = await calls.video(conversation.id);
    assert.ok(pending);
    const finalKey = `recordings/${conversation.id}/${pending.id}.mp4`;
    keys.push(finalKey);
    await app.get(VideoStorage).concatenate([opening.objectKey, resumed.objectKey], finalKey);
    await finalize.execute(namespace);
    const video = await calls.video(conversation.id);
    assert.ok(video?.objectKey);
    assert.equal(video.objectKey, finalKey);
    assert.equal(video.status, "incomplete");
    assert.equal((await fetch(`${config.endpoint}/${config.bucket}/${video.objectKey}`)).status, 403);
    const output = await storage.send(new GetObjectCommand({ Bucket: config.bucket, Key: video.objectKey }));
    const path = join(dir, "recording.mp4");
    await writeFile(path, await output.Body!.transformToByteArray());
    const dimensions = execFileSync("ffprobe", [
      "-v", "error", "-select_streams", "v", "-show_entries", "stream=width,height", "-of", "csv=p=0", path,
    ]).toString().trim();
    assert.equal(dimensions, "1280,720");
    for (const [time, channel] of [["0.5", 0], ["1.5", 2]] as const) {
      const pixel = execFileSync("ffmpeg", [
        "-v", "error", "-ss", time, "-i", path, "-frames:v", "1", "-vf", "scale=1:1", "-pix_fmt", "rgb24", "-f", "rawvideo", "-",
      ]);
      assert.ok(pixel[channel]! >= 220);
    }
    await finalize.execute(namespace);
    assert.deepEqual(await calls.video(conversation.id), video);
    const archived = await calls.deleteVideo(video.id);
    assert.ok(archived?.deletedAt && archived.updatedAt > video.updatedAt);
    assert.equal(await calls.video(conversation.id), undefined);
    assert.equal(await calls.deleteVideo(video.id), undefined);
    assert.equal((await calls.list(conversation.id)).length, 2);
    const restored = await calls.restoreVideo(video.id);
    assert.ok(restored && restored.updatedAt > archived.updatedAt);
    assert.equal(await calls.restoreVideo(video.id), undefined);
    assert.equal((await calls.video(conversation.id))?.objectKey, finalKey);
    throw rollback;
  }), error => error === rollback);
});
