import { EgressClient, EgressStatus, RoomServiceClient } from "livekit-server-sdk";
import { GetObjectCommand, S3Client } from "@aws-sdk/client-s3";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { writeFile } from "node:fs/promises";
import { setTimeout as delay } from "node:timers/promises";
import { Client } from "pg";

function localDatabase() {
  const database = new URL(process.env.PLAYWRIGHT_DATABASE_URL ?? "postgresql://ollu:ollu@127.0.0.1:54329/ollu");
  assert.ok(!process.env.PLAYWRIGHT_BASE_URL && ["127.0.0.1", "localhost"].includes(database.hostname)
    && database.pathname === "/ollu" && !database.search);
  return new Client({ connectionString: database.href });
}

const livekit = ["ws://127.0.0.1:17880", "ollulocal", "synthetic-ollu-livekit-only-development"] as const;

async function busyRecorders(egress: EgressClient, rooms: RoomServiceClient, startedAt: Date) {
  const jobs = await egress.listEgress({ active: true });
  if (!jobs.length) return 0;
  const open = await rooms.listRooms();
  return jobs.filter(job => {
    if (job.status !== EgressStatus.EGRESS_STARTING) return true;
    // A crashed test stack can retain STARTING after the room has gone.
    // A new attempt, an update or a live room must still block the next test.
    const lastChange = Math.max(Number(job.startedAt), Number(job.updatedAt)) / 1_000_000;
    return !lastChange || lastChange >= startedAt.getTime() - 300_000 ||
      open.some(room => room.sid === job.roomId || room.name === job.roomName);
  }).length;
}

async function waitForIdle(client: Client, startedAt: Date) {
  const egress = new EgressClient(...livekit);
  const rooms = new RoomServiceClient(...livekit);
  const deadline = Date.now() + 35_000;
  for (;;) {
    const pending = await client.query(`
      SELECT 1 FROM call_recordings WHERE created_at >= $1
        AND status IN ('preparing', 'active', 'finalizing') AND deleted_at IS NULL LIMIT 1`, [startedAt]);
    const jobs = await busyRecorders(egress, rooms, startedAt);
    if (!pending.rowCount && !jobs) return;
    assert.ok(Date.now() < deadline, `Recorder still busy: ${jobs} Egress jobs, pending attempts: ${!!pending.rowCount}`);
    await delay(250);
  }
}

// This session lock serializes Playwright workers against their shared local
// recorder. Do not stop unrelated jobs or retire attempts on the API's behalf.
export async function withRecorder(run: () => Promise<void>) {
  const client = localDatabase();
  await client.connect();
  try {
    await client.query("SET lock_timeout = '240s'");
    await client.query("SELECT pg_advisory_lock(hashtext('ollu-playwright-recorder'))");
    const startedAt = new Date();
    await waitForIdle(client, startedAt);
    try {
      await run();
    } finally {
      await waitForIdle(client, startedAt);
    }
  } finally {
    await client.end();
  }
}

export async function recordingFor(first: string, second: string) {
  const client = localDatabase();
  await client.connect();
  try {
    const result = await client.query<{
      id: string; egress_id: string; status: string; object_key: string;
      elapsed_ms: string; room_sid: string | null; conversation_id: string; created_at: Date; retired_at: Date | null;
    }>(`
      SELECT r.id, r.egress_id, r.status, r.object_key, r.elapsed_ms, r.room_sid, r.conversation_id, r.created_at, r.retired_at
      FROM call_recordings r
      JOIN conversations c ON c.id = r.conversation_id
      JOIN users a ON a.id = c.first_guest_id
      JOIN users b ON b.id = c.second_guest_id
      WHERE a.guest_token_hash IN ($1, $2) AND b.guest_token_hash IN ($1, $2)
        AND c.created_at > statement_timestamp() - interval '3 minutes'
        AND r.deleted_at IS NULL AND c.deleted_at IS NULL
      ORDER BY r.id`, [first, second].map(token => createHash("sha256").update(token).digest("hex")));
    return result.rows;
  } finally {
    await client.end();
  }
}

export async function finalVideo(conversationId: string) {
  const client = localDatabase();
  await client.connect();
  try {
    const result = await client.query<{ object_key: string | null; status: string }>(
      "SELECT object_key, status FROM video_recordings WHERE conversation_id = $1 AND deleted_at IS NULL",
      [conversationId],
    );
    assert.equal(result.rowCount, 1);
    return result.rows[0]!;
  } finally {
    await client.end();
  }
}

export async function downloadRecording(key: string, path: string) {
  assert.match(key, /^recordings\/[a-f\d-]+\/[a-f\d-]+\.(ogg|mp4)$/);
  const endpoint = "http://127.0.0.1:19000";
  const bucket = "ollu-local";
  assert.equal((await fetch(`${endpoint}/${bucket}/${key}`)).status, 403);
  const client = new S3Client({
    region: "us-east-1", endpoint, forcePathStyle: true,
    credentials: { accessKeyId: "ollulocal", secretAccessKey: "synthetic-ollu-storage-only" },
  });
  try {
    const result = await client.send(new GetObjectCommand({ Bucket: bucket, Key: key }));
    assert.ok(result.Body);
    await writeFile(path, await result.Body.transformToByteArray());
  } finally {
    client.destroy();
  }
}

export async function stopRecording(first: string, second: string) {
  const [call] = await recordingFor(first, second);
  assert.ok(call && call.status === "active" && call.egress_id);
  await new EgressClient(...livekit).stopEgress(call.egress_id);
}
