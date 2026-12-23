import { Injectable, type OnModuleDestroy, type OnModuleInit } from "@nestjs/common";
import { AppConfig } from "../../config/config.module.js";
import { AttachmentStorage } from "./attachment-storage.js";
import { ChatRepository } from "./chat.repository.js";

@Injectable()
export class PendingUploads implements OnModuleInit, OnModuleDestroy {
  private timer?: NodeJS.Timeout;

  constructor(
    private readonly messages: ChatRepository,
    private readonly storage: AttachmentStorage,
    private readonly config: AppConfig,
  ) {}

  onModuleInit() {
    this.timer = setInterval(() => void this.reconcile(), 30_000);
  }

  onModuleDestroy() {
    clearInterval(this.timer);
  }

  stage(conversationId: string) {
    return this.messages.stageAttachment(this.config.presenceNamespace, conversationId);
  }

  async reconcile(key?: string) {
    try {
      const abandoned = await this.messages.claimDiscards(this.config.presenceNamespace, key);
      for (const upload of abandoned) {
        await this.storage.discard(upload.objectKey);
        await this.messages.discarded(upload.id);
      }
    } catch {
      // Leave the durable claim for a retry after either service recovers.
    }
  }
}
