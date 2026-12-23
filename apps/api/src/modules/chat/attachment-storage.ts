import { DeleteObjectCommand, GetObjectCommand, PutObjectCommand, S3Client } from "@aws-sdk/client-s3";
import { Injectable, type OnModuleDestroy } from "@nestjs/common";
import { createHash } from "node:crypto";
import type { ChatAttachment } from "@ollu/contracts";
import { AppConfig } from "../../config/config.module.js";
import type { Attachment } from "./chat.repository.js";

@Injectable()
export class AttachmentStorage implements OnModuleDestroy {
  private readonly client;
  private readonly bucket;

  constructor(config: AppConfig) {
    this.client = new S3Client(config.storage);
    this.bucket = config.storage.bucket;
  }

  async store(key: string, type: ChatAttachment["type"], data: Buffer, source: Buffer = data): Promise<Attachment> {
    await this.client.send(new PutObjectCommand({
      Bucket: this.bucket, Key: key, Body: data, ContentType: type, CacheControl: "private, no-store",
    }), { abortSignal: AbortSignal.timeout(120_000) });
    return {
      attachmentKey: key, attachmentType: type, attachmentBytes: data.length,
      // A retry is identified by the upload, even when the encoder produces different bytes.
      attachmentDigest: createHash("sha256").update(source).digest("hex"),
    };
  }

  async read(key: string) {
    const result = await this.client.send(new GetObjectCommand({ Bucket: this.bucket, Key: key }));
    return result.Body?.transformToByteArray();
  }

  async discard(key: string) {
    await this.client.send(new DeleteObjectCommand({ Bucket: this.bucket, Key: key }));
  }

  onModuleDestroy() {
    this.client.destroy();
  }
}
