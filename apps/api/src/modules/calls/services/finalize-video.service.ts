import { Injectable } from "@nestjs/common";
import { CallsRepository } from "../calls.repository.js";
import { VideoStorage } from "../video-storage.js";

@Injectable()
export class FinalizeVideoService {
  constructor(
    private readonly calls: CallsRepository,
    private readonly storage: VideoStorage,
  ) {}

  async execute(namespace: string) {
    const video = await this.calls.leaseVideo(namespace);
    if (!video) return;
    try {
      const attempts = await this.calls.list(video.conversationId);
      const keys = attempts.filter(part => part.status === "complete" || part.status === "incomplete")
        .map(part => part.objectKey);
      if (!keys.length) return this.calls.settleVideo(video, { status: "failed", objectKey: null });
      const objectKey = keys.length === 1 ? keys[0]! : `recordings/${video.conversationId}/${video.id}.mp4`;
      if (keys.length > 1) await this.storage.concatenate(keys, objectKey);
      const status = attempts.every(part => part.status === "complete") ? "complete" : "incomplete";
      return this.calls.settleVideo(video, { status, objectKey });
    } catch {
      // Preserve every segment and the stable output key through a retry.
      return this.calls.settleVideo(video);
    }
  }
}
