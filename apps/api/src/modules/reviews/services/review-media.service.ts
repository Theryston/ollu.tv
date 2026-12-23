import { GetObjectCommand, S3Client } from "@aws-sdk/client-s3";
import { Injectable, NotFoundException, type OnModuleDestroy, ServiceUnavailableException } from "@nestjs/common";
import { Readable } from "node:stream";
import { AppConfig } from "../../../config/config.module.js";
import { ReviewsRepository } from "../reviews.repository.js";

@Injectable()
export class ReviewMediaService implements OnModuleDestroy {
  private readonly storage: S3Client;

  constructor(private readonly reviews: ReviewsRepository, private readonly config: AppConfig) {
    this.storage = new S3Client(config.storage);
  }

  async execute(accountId: string, kind: "attachment" | "recording", { id, mediaId }: { id: string; mediaId: string }) {
    const media = await this.reviews.media(id, mediaId, kind);
    if (!media) throw new NotFoundException();
    await this.reviews.log({ accountId, kind, conversationId: id, mediaId });
    const file = await this.storage.send(new GetObjectCommand({
      Bucket: this.config.storage.bucket, Key: media.key,
    })).catch(() => { throw new ServiceUnavailableException(); });
    if (!(file.Body instanceof Readable)) throw new ServiceUnavailableException();
    return { stream: file.Body, type: media.type, length: file.ContentLength };
  }

  onModuleDestroy() {
    this.storage.destroy();
  }
}
