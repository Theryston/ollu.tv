import { createAdmin, signIn } from "./admin-client.js";
import { adminHistorySchema } from "@ollu/contracts";
import assert from "node:assert/strict";
import { randomUUID, randomUUIDv7 } from "node:crypto";
import { execFileSync } from "node:child_process";
import { before, test } from "node:test";
import sharp from "sharp";
import { chatMessageSchema, chatSendReplySchema, reservedOpeningSchema } from "@ollu/contracts";
import { ListObjectsV2Command, S3Client } from "@aws-sdk/client-s3";
import { AppConfig } from "../src/config/config.module.js";
import { openTab, player } from "./match-client.js";
import { guest } from "./presence-client.js";
import { pair } from "./chat-client.js";

// These tests may create private objects only in the disposable local bucket.
before(() => {
  for (const key of Object.keys(process.env)) if (key.startsWith("S3_")) delete process.env[key];
});

type Participant = Awaited<ReturnType<typeof pair>>[number];
const png = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=", "base64");

function upload(guest: Participant, clientId = randomUUID(), files: (Uint8Array | Blob)[] = [png], viewOnce = false, text = "") {
  const body = new FormData();
  for (const [key, value] of Object.entries({ ...guest.scope, tab: guest.socket.id!, clientId, text })) {
    body.set(key, value);
  }
  if (viewOnce) body.set("viewOnce", "true");
  for (const file of files) body.append("file", file instanceof Blob ? file : new Blob([new Uint8Array(file)], { type: "image/png" }), "photo.png");
  return fetch(new URL("/chat/attachments", guest.url), { method: "POST", headers: { cookie: guest.cookie }, body });
}

test("a multipart line break counts once at the caption limit", async (context) => {
  const [owner] = await pair(context);
  const caption = "a".repeat(999) + "\n" + "b".repeat(1000);
  const response = await upload(owner!, randomUUID(), [png], false, caption);
  assert.equal(response.status, 200);
  const saved = chatSendReplySchema.parse(await response.json());
  assert.ok(saved.ok);
  assert.equal(saved.message.text, caption);
  assert.equal((await upload(owner!, randomUUID(), [png], false, caption + "x")).status, 400);
});

function attachmentRequest(guest: Participant, messageId: string, route: string, extra: object = {}) {
  return fetch(new URL(`/chat/attachments/${route}`, guest.url), {
    method: "POST",
    headers: { cookie: guest.cookie, "Content-Type": "application/json" },
    body: JSON.stringify({ ...guest.scope, tab: guest.socket.id, messageId, ...extra }),
  });
}

function open(guest: Participant, messageId: string, openingId?: string) {
  return attachmentRequest(guest, messageId, "open", { openingId });
}

async function sendOnce(guest: Participant, data: Buffer = png) {
  const saved = chatSendReplySchema.parse(await (await upload(guest, randomUUID(), [data], true)).json());
  assert.ok(saved.ok && saved.message.attachment?.viewOnce);
  return saved.message.id;
}

test("only one concurrent recipient can reserve and fetch a view-once attachment across workers", async (context) => {
  const [owner, peer] = await pair(context);
  assert.ok(owner && peer);
  const id = await sendOnce(owner);
  assert.equal((await attachmentRequest(owner, id, "reserve")).status, 403);
  const workers = [peer, { ...peer, url: peer.alternateUrl }];
  const replies = await Promise.all(workers.map((guest) => attachmentRequest(guest, id, "reserve")));
  assert.deepEqual(replies.map(({ status }) => status).sort(), [200, 403]);
  const { openingId } = reservedOpeningSchema.parse(await replies.find((reply) => reply.ok)!.json());
  assert.equal((await open(owner, id, openingId)).status, 403);
  const downloads = await Promise.all(workers.map((guest) => open(guest, id, openingId)));
  assert.deepEqual(downloads.map(({ status }) => status).sort(), [200, 403]);
  assert.deepEqual(Buffer.from(await downloads.find((reply) => reply.ok)!.arrayBuffer()), png);
  assert.equal((await attachmentRequest(peer, id, "reserve")).status, 403);
});

async function reserve(guest: Participant, id: string) {
  const response = await attachmentRequest(guest, id, "reserve");
  assert.equal(response.status, 200);
  return reservedOpeningSchema.parse(await response.json()).openingId;
}

function finish(guest: Participant, id: string, openingId: string, action: "prepare" | "display" | "release") {
  return attachmentRequest(guest, id, "finish", { openingId, action });
}

test("a decoded first frame stays exclusive until display or cancellation across workers", async (context) => {
  const [owner, peer] = await pair(context);
  assert.ok(owner && peer);
  const id = await sendOnce(owner);
  const opening = await reserve(peer, id);
  assert.equal((await finish(peer, id, opening, "prepare")).status, 403);
  assert.equal((await open(peer, id, opening)).status, 200);
  assert.equal((await finish(peer, id, opening, "prepare")).status, 200);
  assert.equal((await finish({ ...peer, url: peer.alternateUrl }, id, opening, "prepare")).status, 200);
  const history = await peer.history();
  assert.ok(history.ok && !history.messages[0]?.attachment?.opened);
  assert.equal((await attachmentRequest(peer, id, "reserve")).status, 403);
  assert.equal((await finish(peer, id, opening, "release")).status, 200);
  assert.notEqual(await reserve(peer, id), opening);
});

test("a failed first frame can retry, but an old attempt cannot release or display the new opening", async (context) => {
  const [owner, peer] = await pair(context);
  assert.ok(owner && peer);
  const id = await sendOnce(owner, video(1));
  const read = await peer.socket.timeout(3_000).emitWithAck("chat:receipt", { ...peer.scope, receipt: "read", ids: [id] });
  assert.deepEqual(read, { ok: true });
  const beforeOpening = await peer.history();
  assert.ok(beforeOpening.ok);
  const pixels = await previewPixels(beforeOpening.messages[0]?.attachment?.preview);
  // Only the first video frame is orange.
  assert.ok(pixels[0]! > 220 && pixels[1]! > 120 && pixels[2]! < 30);
  const first = await reserve(peer, id);
  assert.equal((await finish(peer, id, first, "display")).status, 403);
  assert.equal((await open(peer, id, first)).status, 200);
  assert.equal((await finish(peer, id, first, "release")).status, 200);
  assert.deepEqual(await peer.history(), beforeOpening);
  const retry = await reserve(peer, id);
  assert.notEqual(retry, first);
  assert.equal((await open(peer, id, first)).status, 403);
  assert.equal((await open(peer, id, retry)).status, 200);
  for (const action of ["display", "release"] as const) {
    assert.equal((await finish(owner, id, retry, action)).status, 403);
    assert.equal((await finish(peer, id, first, action)).status, 403);
  }
  const confirmations = await Promise.all([peer, { ...peer, url: peer.alternateUrl }]
    .map((guest) => finish(guest, id, retry, "display")));
  // A lost response may be retried on another API instance. Only the confirmation is repeatable.
  for (const confirmation of confirmations) {
    assert.equal(confirmation.status, 200);
    assert.deepEqual(await confirmation.json(), { ok: true });
  }
  assert.equal((await finish(peer, id, first, "display")).status, 403);
  assert.equal((await finish(owner, id, retry, "display")).status, 403);
  assert.equal((await finish(peer, id, retry, "release")).status, 403);
  for (const guest of [owner, peer]) {
    assert.equal((await attachmentRequest(guest, id, "reserve")).status, 403);
    assert.equal((await open(guest, id, retry)).status, 403);
  }
  const history = await peer.history();
  assert.ok(history.ok);
  const attachment = history.messages[0]?.attachment;
  assert.ok(attachment?.viewOnce && attachment.opened);
  assert.equal(attachment.preview, undefined);
});

test("a transferred controller can replace an unfinished attempt but cannot reopen displayed media", async (context) => {
  const [owner, peer] = await pair(context);
  assert.ok(owner && peer);
  const id = await sendOnce(owner);
  const first = await reserve(peer, id);
  assert.equal((await open(peer, id, first)).status, 200);
  const tab = await openTab(context, peer.url, peer.cookie, peer.group);
  const watching = await tab.wait("matched");
  const observer = { ...peer, socket: tab.socket };
  assert.equal((await attachmentRequest(observer, id, "reserve")).status, 403);
  const moved = await tab.command({ action: "transfer", version: watching.version });
  assert.ok(moved.ok && moved.view.status === "matched");
  const current = { ...observer, scope: { ...peer.scope, pairId: moved.view.pairId } };
  for (const stale of [peer, current]) assert.equal((await finish(stale, id, first, "display")).status, 403);
  const next = await reserve(current, id);
  assert.equal((await open(current, id, next)).status, 200);
  assert.equal((await finish(current, id, next, "display")).status, 200);
  const back = await peer.command({ action: "transfer", version: moved.view.version });
  assert.ok(back.ok && back.view.status === "matched");
  const resumed = { ...peer, scope: { ...peer.scope, pairId: back.view.pairId } };
  assert.equal((await attachmentRequest(resumed, id, "reserve")).status, 403);
  assert.equal((await open(resumed, id, first)).status, 403);
  assert.equal((await finish(resumed, id, next, "display")).status, 403);
  assert.equal((await finish(current, id, next, "display")).status, 403);
});

async function previewPixels(preview: string | undefined) {
  const prefix = "data:image/webp;base64,";
  assert.ok(preview && preview.startsWith(prefix) && preview.length <= 256);
  const image = sharp(Buffer.from(preview.slice(prefix.length), "base64"));
  const { format, width, height, hasAlpha, exif, icc, xmp } = await image.metadata();
  assert.deepEqual([format, width, height, hasAlpha, exif, icc, xmp], ["webp", 4, 4, false, undefined, undefined, undefined]);
  return image.raw().toBuffer();
}

test("chat contracts allow legacy attachments and restrict previews to unopened View-once Media from the partner", async () => {
  const attachment = { type: "image/png", bytes: 512, viewOnce: true };
  const message = {
    id: randomUUIDv7(), conversationId: randomUUIDv7(), sequence: 1, receipt: "saved",
    text: "", createdAt: new Date().toISOString(), from: "partner", attachment,
  };
  assert.deepEqual(chatMessageSchema.parse(message), message);
  const webp = async (size: number) => {
    const data = await sharp({ create: { width: size, height: size, channels: 3, background: "green" } }).webp().toBuffer();
    return `data:image/webp;base64,${data.toString("base64")}`;
  };
  const preview = await webp(4);
  const withPreview = { ...message, attachment: { ...attachment, preview } };
  assert.deepEqual(chatMessageSchema.parse(withPreview), withPreview);
  assert.equal(chatMessageSchema.safeParse({ ...withPreview, from: "self", clientId: randomUUID() }).success, false);
  for (const invalid of [
    { viewOnce: undefined }, { opened: true }, { preview: "https://example.org/image.webp" },
    { preview: "data:image/webp;base64,UklGRg==" }, { preview: await webp(100) },
    { preview: preview + "A".repeat(256) }, { preview: "data:image/png;base64," + png.toString("base64") },
  ]) {
    assert.equal(chatMessageSchema.safeParse({ ...message, attachment: { ...withPreview.attachment, ...invalid } }).success, false);
  }
});

test("a view-once photo only gives its recipient a tiny preview, even on sender retry", async (context) => {
  const [owner, peer] = await pair(context);
  assert.ok(owner && peer);
  const photo = await sharp({ create: { width: 120, height: 80, channels: 3, background: "blue" } })
    .withMetadata().png().toBuffer();
  const clientId = randomUUID();
  const response = await upload(owner, clientId, [photo], true);
  assert.equal(response.status, 200);
  const saved = chatSendReplySchema.parse(await response.json());
  assert.ok(saved.ok);
  assert.deepEqual(saved.message.attachment, { type: "image/png", bytes: photo.length, viewOnce: true });
  assert.equal((await open(owner, saved.message.id)).status, 403);
  assert.equal((await open(peer, saved.message.id)).status, 403);
  assert.equal((await upload(owner, clientId, [photo])).status, 400);
  const retry = await upload(owner, clientId, [photo], true);
  assert.deepEqual(chatSendReplySchema.parse(await retry.json()), saved);
  const sent = await owner.history();
  assert.ok(sent.ok && sent.messages.length === 1);
  assert.deepEqual(sent.messages[0]?.attachment, saved.message.attachment);
  const received = await peer.history();
  assert.ok(received.ok && received.messages.length === 1);
  const attachment = received.messages[0]?.attachment;
  const pixels = await previewPixels(attachment?.preview);
  assert.ok(pixels[2]! > 220 && pixels[0]! < 30 && pixels[1]! < 30);
  assert.deepEqual(attachment, { ...saved.message.attachment, preview: attachment?.preview });
});

test("a private photo is part of the message and both participants can reopen it", async (context) => {
  const [owner, peer] = await pair(context);
  assert.ok(owner && peer);
  const response = await upload(owner);
  assert.equal(response.status, 200);
  const saved = chatSendReplySchema.parse(await response.json());
  assert.ok(saved.ok);
  const { id, attachment } = saved.message;
  assert.deepEqual(attachment, { type: "image/png", bytes: png.length });
  const history = await peer.history();
  assert.ok(history.ok);
  assert.deepEqual(history.messages[0]?.attachment, attachment);
  for (const viewer of [peer, owner, peer]) {
    const photo = await open(viewer, id);
    assert.equal(photo.status, 200);
    assert.equal(photo.headers.get("content-type"), "image/png");
    assert.equal(photo.headers.get("cache-control"), "private, no-store");
    assert.deepEqual(Buffer.from(await photo.arrayBuffer()), png);
  }
});

test("one complete photo up to 10 MB is accepted regardless of the filename or content type claim", async (context) => {
  const [owner, peer] = await pair(context);
  assert.ok(owner && peer);
  const exact = Buffer.alloc(10 * 1024 * 1024);
  png.copy(exact);
  for (const files of [[], [png, png], [Buffer.from("not a PNG")], [png.subarray(0, 42)], [Buffer.concat([exact, Buffer.from([0])])]]) {
    const response = await upload(owner, randomUUID(), files);
    assert.ok([400, 413].includes(response.status), `Expected attachment validation, got ${response.status}`);
  }
  assert.deepEqual(await peer.history(), { ok: true, messages: [], more: false });
  const saved = chatSendReplySchema.parse(await (await upload(owner, randomUUID(), [exact])).json());
  assert.ok(saved.ok);
  assert.equal(saved.message.attachment?.bytes, exact.length);
});

test("concurrent retries leave a single private object and a single message", async (context) => {
  const [owner, peer] = await pair(context);
  assert.ok(owner && peer);
  const clientId = randomUUID();
  const replies = await Promise.all([0, 1].map(async () => chatSendReplySchema.parse(await (await upload(owner, clientId)).json())));
  assert.ok(replies[0]?.ok);
  assert.deepEqual(replies[1], replies[0]);
  const updated = Buffer.concat([png, Buffer.from([0])]);
  const conflicting = await upload(owner, clientId, [updated]);
  assert.equal(conflicting.status, 400);
  const history = await peer.history();
  assert.ok(history.ok && history.messages.length === 1);

  const config = new AppConfig(process.env).storage;
  const storage = new S3Client(config);
  context.after(() => storage.destroy());
  const list = await storage.send(new ListObjectsV2Command({
    Bucket: config.bucket, Prefix: `attachments/${owner.scope.conversationId}/`,
  }));
  assert.equal(list.Contents?.length, 1);
  const key = list.Contents[0]?.Key;
  assert.ok(key);
  const anonymous = await fetch(new URL(`/${config.bucket}/${key}`, config.endpoint));
  assert.equal(anonymous.status, 403);
});

test("a third Guest, a superseded tab and a departed participant cannot fetch photos", async (context) => {
  const [owner, peer] = await pair(context);
  assert.ok(owner && peer);
  const response = await upload(owner);
  const saved = chatSendReplySchema.parse(await response.json());
  assert.ok(saved.ok);
  const { id } = saved.message;
  assert.equal((await open({ ...peer, cookie: await guest(peer.url) }, id)).status, 403);
  const observer = await openTab(context, owner.url, owner.cookie, owner.group);
  const watching = await observer.wait("matched");
  assert.equal((await open({ ...owner, socket: observer.socket }, id)).status, 403);
  const moved = await observer.command({ action: "transfer", version: watching.version });
  assert.ok(moved.ok && moved.view.status === "matched");
  assert.equal((await open(owner, id)).status, 403);
  assert.equal((await upload(owner)).status, 403);
  await peer.command({ action: "leave", pairId: peer.scope.pairId });
  assert.equal((await open(peer, id)).status, 403);
});

test("Next invalidates the original upload scope and keeps the old photo out of the next Match", async (context) => {
  const [owner, peer] = await pair(context);
  assert.ok(owner && peer);
  const saved = chatSendReplySchema.parse(await (await upload(owner)).json());
  assert.ok(saved.ok);
  const protectedId = await sendOnce(peer);
  const openingId = await reserve(owner, protectedId);
  const first = await owner.wait("matched");
  const next = await owner.command({ action: "next", pairId: owner.scope.pairId });
  assert.ok(next.ok);
  const newPartner = await player(context, owner.url, "US", "BR");
  await newPartner.start();
  for (const guest of [owner, newPartner]) {
    const { attemptId } = await guest.wait("connecting", guest === owner ? first.version : -1);
    await guest.command({ action: "acknowledge", attemptId });
  }
  const { conversationId, pairId } = await owner.wait("matched", first.version);
  assert.ok(conversationId && conversationId !== owner.scope.conversationId);
  assert.equal((await upload(owner)).status, 403);
  assert.equal((await open(owner, saved.message.id)).status, 403);
  assert.equal((await open({ ...owner, scope: { conversationId, pairId } }, saved.message.id)).status, 403);
  for (const viewer of [owner, { ...owner, scope: { conversationId, pairId } }]) {
    assert.equal((await open(viewer, protectedId, openingId)).status, 403);
    assert.equal((await attachmentRequest(viewer, protectedId, "reserve")).status, 403);
    assert.equal((await finish(viewer, protectedId, openingId, "display")).status, 403);
  }
  const history = await owner.socket.timeout(3_000).emitWithAck("chat:history", { conversationId, pairId, after: 0 });
  assert.deepEqual(history, { ok: true, messages: [], more: false });
});

function video(seconds: number) {
  return execFileSync("ffmpeg", [
    "-v", "error", "-f", "lavfi", "-i", "color=c=blue:size=96x64:rate=10,drawbox=color=orange:t=fill:enable=not(n)",
    "-t", String(seconds), "-c:v", "libvpx", "-threads", "1", "-f", "webm", "pipe:1",
  ]);
}

test("a regular video is identified by its content, saved once and playable again only in its Conversation", async (context) => {
  const [owner, peer] = await pair(context);
  assert.ok(owner && peer);
  const data = video(1);
  const clientId = randomUUID();
  // The upload helper deliberately identifies every file as a PNG.
  const response = await upload(owner, clientId, [data]);
  assert.equal(response.status, 200);
  const saved = chatSendReplySchema.parse(await response.json());
  assert.ok(saved.ok);
  assert.deepEqual(saved.message.attachment, { type: "video/webm", bytes: data.length });
  const retry = await upload(owner, clientId, [data]);
  assert.deepEqual(chatSendReplySchema.parse(await retry.json()), saved);
  const history = await peer.history();
  assert.ok(history.ok && history.messages.length === 1);
  assert.deepEqual(history.messages[0]?.attachment, saved.message.attachment);
  const { id } = saved.message;
  for (const viewer of [peer, owner, peer]) {
    const replay = await open(viewer, id);
    assert.equal(replay.headers.get("content-type"), "video/webm");
    assert.equal(replay.headers.get("cache-control"), "private, no-store");
    assert.deepEqual(Buffer.from(await replay.arrayBuffer()), data);
  }
  assert.equal((await open({ ...peer, cookie: await guest(peer.url) }, id)).status, 403);
  await peer.command({ action: "leave", pairId: peer.scope.pairId });
  assert.equal((await open(peer, id)).status, 403);
});

test("retrying a converted clip returns the same playable video with its audio", async (context) => {
  const [owner, peer] = await pair(context);
  assert.ok(owner && peer);
  const source = execFileSync("ffmpeg", [
    "-v", "error", "-f", "lavfi", "-i", "color=c=blue:size=96x64:rate=10", "-f", "lavfi", "-i", "sine=frequency=440",
    "-t", "1", "-c:v", "mpeg4", "-threads", "1", "-c:a", "pcm_s16le", "-f", "matroska", "pipe:1",
  ]);
  const clientId = randomUUID();
  const response = await upload(owner, clientId, [source]);
  assert.equal(response.status, 200);
  const saved = chatSendReplySchema.parse(await response.json());
  assert.ok(saved.ok);
  const retry = await upload(owner, clientId, [source]);
  assert.deepEqual(chatSendReplySchema.parse(await retry.json()), saved);
  const result = await open(peer, saved.message.id);
  const data = Buffer.from(await result.arrayBuffer());
  assert.deepEqual(saved.message.attachment, { type: "video/mp4", bytes: data.length });
  const codecs = execFileSync("ffprobe", ["-v", "error", "-show_entries", "stream=codec_name", "-of", "csv=p=0", "pipe:0"],
    { input: data, encoding: "utf8" });
  assert.deepEqual(codecs.trim().split("\n"), ["h264", "aac"]);
});

test("an extra frame exceeds the two-minute limit, even when the file is small", async (context) => {
  const [owner, peer] = await pair(context);
  assert.ok(owner && peer);
  const tooLong = await upload(owner, randomUUID(), [video(120.1)]);
  assert.equal(tooLong.status, 422);
  assert.equal((await upload(owner, randomUUID(), [video(120.1)], true)).status, 422);
  assert.deepEqual(await peer.history(), { ok: true, messages: [], more: false });
  const exact = await upload(owner, randomUUID(), [video(120)]);
  assert.equal(exact.status, 200);
});

test("a one-second MP4 can use exactly 100 MB but cannot exceed it by one byte", async (context) => {
  const [owner, peer] = await pair(context);
  assert.ok(owner && peer);
  const mp4 = execFileSync("ffmpeg", [
    "-v", "error", "-f", "lavfi", "-i", "color=c=lime:size=96x64:rate=10", "-t", "1",
    "-c:v", "libx264", "-threads", "1", "-movflags", "frag_keyframe+empty_moov", "-f", "mp4", "pipe:1",
  ]);
  const size = 100 * 1024 * 1024;
  // A free box pads the file without changing its media duration.
  const free = Buffer.alloc(size - mp4.length);
  free.writeUInt32BE(free.length);
  free.write("free", 4);
  const exact = new Blob([mp4, free], { type: "video/mp4" });
  const over = await upload(owner, randomUUID(), [new Blob([exact, "x"])]);
  assert.equal(over.status, 413, await over.text());
  assert.deepEqual(await peer.history(), { ok: true, messages: [], more: false });
  const response = await upload(owner, randomUUID(), [exact]);
  assert.equal(response.status, 200);
  const saved = chatSendReplySchema.parse(await response.json());
  assert.ok(saved.ok);
  assert.deepEqual(saved.message.attachment, { type: "video/mp4", bytes: size });
});

test("an unreadable, partial or audio-only WebM cannot create a message", async (context) => {
  const [owner, peer] = await pair(context);
  assert.ok(owner && peer);
  const damaged = video(2);
  const marker = damaged.indexOf(Buffer.from([0x9d, 0x01, 0x2a]));
  assert.ok(marker > 0);
  damaged[marker] = 0;
  const audio = execFileSync("ffmpeg", [
    "-v", "error", "-f", "lavfi", "-i", "sine=frequency=440", "-t", "1", "-c:a", "libopus", "-f", "webm", "pipe:1",
  ]);
  for (const data of [damaged, video(2).subarray(0, 180), audio]) {
    const response = await upload(owner, randomUUID(), [data]);
    assert.equal(response.status, 400);
  }
  assert.deepEqual(await peer.history(), { ok: true, messages: [], more: false });
});

test("administrative replays are logged without consuming the recipient's opening", async (context) => {
  const [owner, peer] = await pair(context);
  assert.ok(owner && peer);
  const id = await sendOnce(owner);
  const cookie = await signIn(owner.url, createAdmin());
  const url = owner.url + "/admin/conversations/" + owner.scope.conversationId;
  const media = url + "/attachments/" + id;
  assert.equal((await fetch(media, { headers: { cookie: peer.cookie } })).status, 401);
  for (let i = 0; i < 2; i++) {
    const response = await fetch(media, { headers: { cookie } });
    assert.equal(response.status, 200);
    assert.equal(response.headers.get("cache-control"), "private, no-store");
    assert.equal(response.headers.get("content-type"), "image/png");
    assert.deepEqual(Buffer.from(await response.arrayBuffer()), png);
  }
  const history = adminHistorySchema.parse(await (await fetch(url, { headers: { cookie } })).json());
  assert.deepEqual(history.reviews.map(entry => entry.kind), ["history", "attachment", "attachment"]);
  assert.equal(history.messages[0]?.attachment?.viewOnce, true);
  assert.equal(history.messages[0]?.attachment?.opened, false);
  assert.equal((await attachmentRequest(peer, id, "reserve")).status, 200);
});
