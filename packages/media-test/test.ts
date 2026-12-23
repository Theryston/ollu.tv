import assert from "node:assert/strict";
import { mkdir, writeFile } from "node:fs/promises";
import { test } from "node:test";
import { setTimeout as delay } from "node:timers/promises";
import { GetObjectCommand, HeadBucketCommand, S3Client } from "@aws-sdk/client-s3";
import { expect } from "@playwright/test";
import {
  EgressStatus,
  EncodedFileOutput,
  EncodedFileType,
  EncodingOptionsPreset,
  S3Upload,
  TrackSource,
} from "livekit-server-sdk";
import { inspect } from "./inspect.ts";
import { egress, expectPartnerMedia, expectRetiredRoomClosed, publish, rooms, warmUp, withPeers } from "./peers.ts";

// Keep the proof independent of any real AWS or LiveKit configuration.
const endpoint = "http://127.0.0.1:19000";
const bucket = "ollu-local";
const credentials = {
  accessKeyId: "ollulocal",
  secretAccessKey: "synthetic-ollu-storage-only",
};
const storage = new S3Client({ endpoint, region: "us-east-1", credentials, forcePathStyle: true });

test("only authenticated clients can list the recording bucket", async () => {
  await storage.send(new HeadBucketCommand({ Bucket: bucket }));
  const response = await fetch(`${endpoint}/${bucket}`);
  assert.equal(response.status, 403);
});

test("a retired room cannot be recreated by a joining participant", expectRetiredRoomClosed);

test("both browsers are receive-only when no recorder is available", async () => {
  await withPeers(async (name, pages) => {
    await Promise.all(pages.map(async (page) => {
      await assert.rejects(page.evaluate(async () => {
        const context = new AudioContext();
        const [silence] = context.createMediaStreamDestination().stream.getAudioTracks();
        if (!silence) throw new Error("No audio source");
        await window.room.localParticipant.publishTrack(silence);
      }), /insufficient permissions/);
    }));
    const peers = await rooms.listParticipants(name);
    assert.equal(peers.length, 2);
    assert.ok(peers.every(peer => !peer.permission?.canPublish && peer.tracks.length === 0));
  });
});

function startRecording(name: string, filepath: string, video: boolean) {
  const file = new EncodedFileOutput({
    filepath,
    fileType: video ? EncodedFileType.MP4 : EncodedFileType.OGG,
    disableManifest: true,
    output: {
      case: "s3",
      value: new S3Upload({
        endpoint: "http://storage:9000", region: "us-east-1", bucket, forcePathStyle: true,
        accessKey: credentials.accessKeyId, secret: credentials.secretAccessKey,
      }),
    },
  });
  return egress.startRoomCompositeEgress(name, { file }, {
    // A non-empty layout selects the custom web template even for audio-only.
    audioOnly: !video, layout: "grid", encodingOptions: EncodingOptionsPreset.H264_720P_30,
  });
}

async function waitForRecording(egressId: string, status: EgressStatus) {
  const deadline = Date.now() + 30_000;
  while (Date.now() < deadline) {
    const [job] = await egress.listEgress({ egressId });
    assert.ok(job, "Recorder disappeared");
    if (job.status === status) return job;
    assert.ok(job.status < status, `Unexpected recorder state: ${EgressStatus[job.status]}`);
    await delay(100);
  }
  throw new Error(`Recorder did not reach ${EgressStatus[status]}`);
}

async function readiness(room: string, tracks: string[] = []) {
  const query = new URLSearchParams({ room });
  for (const track of tracks) query.append("track", track);
  const response = await fetch(`http://127.0.0.1:17883/ready?${query}`, { method: "HEAD" });
  return response.status;
}

async function revokeOnInterruption(name: string, egressId: string) {
  await expect.poll(async () => {
    const [current] = await egress.listEgress({ egressId });
    return current?.status;
  }).not.toBe(EgressStatus.EGRESS_ACTIVE);
  await Promise.all(["a", "b"].map(identity => rooms.updateParticipant(name, identity, {
    permission: { canSubscribe: true, canPublish: false },
  })));
}

async function inspectPrivateFile(filepath: string, video: boolean) {
  const response = await fetch(`${endpoint}/${bucket}/${filepath}`);
  assert.equal(response.status, 403);
  const object = await storage.send(new GetObjectCommand({ Bucket: bucket, Key: filepath }));
  assert.ok(object.Body);
  await mkdir("test-results", { recursive: true });
  const path = video ? "test-results/Video.mp4" : "test-results/Voice.ogg";
  await writeFile(path, await object.Body.transformToByteArray());
  inspect(path, video);
}

for (const video of [false, true]) {
  const mode = video ? "Video" : "Voice";
  test(`${mode} records both browsers from the first signal until interruption`, async () => {
    await withPeers(async (name, pages, room) => {
      const filepath = `proof/${name}.${video ? "mp4" : "ogg"}`;
      const started = performance.now();
      const { egressId } = await startRecording(name, filepath, video);
      await waitForRecording(egressId, EgressStatus.EGRESS_ACTIVE);
      await expect.poll(() => readiness(room)).toBe(204);
      assert.equal(await readiness(room, ["TR_unknown"]), 503);
      console.log(`${mode} ready in ${Math.round(performance.now() - started)} ms`);

      const peers = await rooms.listParticipants(name);
      assert.ok(peers.every(peer => !peer.permission?.canPublish && peer.tracks.length === 0));
      const sources = video ? [TrackSource.MICROPHONE, TrackSource.CAMERA] : [TrackSource.MICROPHONE];
      await Promise.all(["a", "b"].map(identity => rooms.updateParticipant(name, identity, {
        permission: { canSubscribe: true, canPublish: true, canPublishSources: sources },
      })));
      const tracks = (await Promise.all(pages.map(page => warmUp(page, video)))).flat();
      assert.equal(tracks.length, video ? 4 : 2);
      await expect.poll(() => readiness(room, tracks), { timeout: 10_000 }).toBe(204);
      await waitForRecording(egressId, EgressStatus.EGRESS_ACTIVE);
      console.log(`${mode} tracks ready in ${Math.round(performance.now() - started)} ms`);

      await Promise.all(pages.map(page => publish(page, video)));
      await Promise.all(pages.map(page => expectPartnerMedia(page, video)));
      await delay(2000);

      // Inject an independent stop. The observer only sees recorder state.
      const interrupted = performance.now();
      await Promise.all([egress.stopEgress(egressId), revokeOnInterruption(name, egressId)]);
      await Promise.all(pages.map(page => page.waitForFunction(() => {
        const room = window.room;
        return !room.localParticipant.permissions?.canPublish &&
          [...room.remoteParticipants.values()].every(peer => peer.trackPublications.size === 0);
      }, undefined, { timeout: 3_000 })));
      console.log(`${mode} publishing stopped in ${Math.round(performance.now() - interrupted)} ms`);
      await expect.poll(() => readiness(room)).toBe(503);
      const end = await waitForRecording(egressId, EgressStatus.EGRESS_COMPLETE);
      assert.equal(end.fileResults.length, 1);
      await inspectPrivateFile(filepath, video);
    });
  });
}

test("a frozen camera stops reporting playback while the room, silent audio and other camera stay ready", async () => {
  await withPeers(async (name, pages, room) => {
    const { egressId } = await startRecording(name, `proof/${name}.mp4`, true);
    try {
      await waitForRecording(egressId, EgressStatus.EGRESS_ACTIVE);
      await Promise.all(["a", "b"].map(identity => rooms.updateParticipant(name, identity, {
        permission: { canSubscribe: true, canPublish: true, canPublishSources: [TrackSource.MICROPHONE, TrackSource.CAMERA] },
      })));
      const tracks = (await Promise.all(pages.map(page => warmUp(page, true)))).flat();
      assert.equal(tracks.length, 4);
      await expect.poll(() => readiness(room, tracks), { timeout: 10_000 }).toBe(204);
      await delay(1500);
      assert.equal(await readiness(room, tracks), 204);
      const stalled = await pages[0]!.evaluate(async () => {
        const source = window.LivekitClient.Track.Source.Camera;
        const camera = window.room.localParticipant.getTrackPublication(source);
        if (!camera?.track?.sender) throw new Error("Missing camera");
        await camera.track.sender.replaceTrack(null);
        return camera.trackSid;
      });
      await expect.poll(() => readiness(room, [stalled]), { timeout: 4_000 }).toBe(503);
      assert.equal(await readiness(room, tracks.filter(sid => sid !== stalled)), 204);
      assert.ok((await rooms.listParticipants(name)).some(peer => peer.tracks.some(track => track.sid === stalled)));
    } finally {
      await egress.stopEgress(egressId);
      await waitForRecording(egressId, EgressStatus.EGRESS_COMPLETE);
    }
  });
});
