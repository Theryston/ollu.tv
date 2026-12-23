import { EgressClient } from "livekit-server-sdk";
import { GetObjectCommand, S3Client } from "@aws-sdk/client-s3";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { writeFile } from "node:fs/promises";
import { Client } from "pg";

export async function recordingFor(first: string, second: string) {
  const database = new URL(process.env.PLAYWRIGHT_DATABASE_URL ?? "postgresql://ollu:ollu@127.0.0.1:54329/ollu");
  assert.ok(!process.env.PLAYWRIGHT_BASE_URL && ["127.0.0.1", "localhost"].includes(database.hostname)
    && database.pathname === "/ollu" && !database.search);
  const client = new Client({ connectionString: database.href });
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
  const egress = new EgressClient("ws://127.0.0.1:17880", "ollulocal", "synthetic-ollu-livekit-only-development");
  await egress.stopEgress(call.egress_id);
}
