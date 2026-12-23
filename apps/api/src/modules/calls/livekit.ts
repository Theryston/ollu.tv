import { HeadObjectCommand, S3Client } from "@aws-sdk/client-s3";
import { Injectable, type OnModuleDestroy } from "@nestjs/common";
import {
  AccessToken, EgressClient, EgressStatus, EncodedFileOutput, EncodedFileType, EncodingOptionsPreset,
  RoomServiceClient, S3Upload, ServerError, TrackSource,
} from "livekit-server-sdk";
import { setTimeout as delay } from "node:timers/promises";
import { AppConfig } from "../../config/config.module.js";
import type { Recording } from "./calls.repository.js";

@Injectable()
export class LiveKit implements OnModuleDestroy {
  readonly rooms;
  private readonly egress;
  private readonly storage;

  constructor(private readonly config: AppConfig) {
    const { url, key, secret } = config.livekit;
    this.rooms = new RoomServiceClient(url, key, secret, { requestTimeout: 2 });
    this.egress = new EgressClient(url, key, secret, { requestTimeout: 2 });
    this.storage = new S3Client({ ...config.storage, maxAttempts: 1 });
  }

  onModuleDestroy() {
    this.storage.destroy();
  }

  createRoom(name: string) {
    return this.rooms.createRoom({ name, maxParticipants: 2, emptyTimeout: 60 });
  }

  async connect(room: string, identity: string) {
    const { url, key, secret } = this.config.livekit;
    const token = new AccessToken(key, secret, { identity, ttl: "30s" });
    token.addGrant({
      room, roomJoin: true, canSubscribe: true, canPublish: false, canPublishData: false,
    });
    return { url, token: await token.toJwt() };
  }

  async job(call: Recording) {
    const [job] = await this.egress.listEgress(call.egressId ? { egressId: call.egressId } : { roomName: call.id });
    if (job?.roomName === call.id && job.roomId === call.roomSid) return job;
  }

  async start(call: Recording) {
    // A previous Start may have succeeded even if its response was lost.
    const existing = await this.job(call);
    if (existing) return existing;
    const { credentials, bucket, region, forcePathStyle } = this.config.storage;
    const video = call.runtime!.mode === "video";
    const file = new EncodedFileOutput({
      filepath: call.objectKey, fileType: video ? EncodedFileType.MP4 : EncodedFileType.OGG, disableManifest: true,
      output: {
        case: "s3",
        value: new S3Upload({
          endpoint: this.config.livekit.egressEndpoint, region, bucket, forcePathStyle,
          accessKey: credentials.accessKeyId, secret: credentials.secretAccessKey,
        }),
      },
    });
    return this.egress.startRoomCompositeEgress(call.id, { file }, {
      audioOnly: !video, layout: "grid", encodingOptions: EncodingOptionsPreset.H264_720P_30,
    });
  }

  async playing(room: string, tracks: string[]) {
    const url = new URL("/ready", this.config.livekit.recorderUrl);
    url.searchParams.set("room", room);
    for (const track of tracks) url.searchParams.append("track", track);
    const response = await fetch(url, { method: "HEAD", cache: "no-store", signal: AbortSignal.timeout(750) });
    return response.status === 204;
  }

  async publication(call: Recording, allow: boolean) {
    const sources = [TrackSource.MICROPHONE];
    if (call.runtime!.mode === "video") sources.push(TrackSource.CAMERA);
    await Promise.all(call.runtime!.identities.map(identity =>
      this.rooms.updateParticipant(call.id, identity, {
        permission: {
          canSubscribe: true, canPublishData: false, canPublish: allow,
          canPublishSources: allow ? sources : [],
        },
      }).catch(error => {
        // A sender that already disconnected has no publication permission
        // to revoke. Still wait for the other sender's revocation.
        if (allow || !(error instanceof ServerError && error.status === 404)) throw error;
      })));
  }

  async close(call: Recording) {
    // An outage can leave both browsers connected in receive-only mode.
    // Revoke any partial grants before giving them a chance to disconnect.
    if (call.egressId || call.runtime!.progress.granted) {
      try {
        await this.publication(call, false);
        // Grant one sync interval for a graceful WebRTC disconnect after both senders are revoked.
        await delay(300);
      } catch {
        // If revocation failed, delete the room immediately.
      }
    }
    // Deleting the physical room also prevents a still-valid JWT from rejoining.
    try {
      await this.rooms.deleteRoom(call.id);
    } catch (error) {
      if (!(error instanceof ServerError && error.status === 404)) throw error;
    }
  }

  async result(call: Recording) {
    const job = await this.job(call);
    if (job?.status === EgressStatus.EGRESS_ACTIVE || job?.status === EgressStatus.EGRESS_STARTING) {
      await this.egress.stopEgress(job.egressId);
      return;
    }
    if (job?.status === EgressStatus.EGRESS_ENDING || (!job && call.egressId)) return;
    const [file] = job?.fileResults ?? [];
    if (!file || file.filename !== call.objectKey || !file.size) return "failed";
    const object = await this.storage.send(
      new HeadObjectCommand({ Bucket: this.config.storage.bucket, Key: call.objectKey }),
      { abortSignal: AbortSignal.timeout(2_000) },
    );
    if (!object.ContentLength) return "failed";
    if (call.runtime!.progress.interrupted || job?.status !== EgressStatus.EGRESS_COMPLETE ||
      Number(file.size) !== object.ContentLength) return "incomplete";
    return "complete";
  }
}
