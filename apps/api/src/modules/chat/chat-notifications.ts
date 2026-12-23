import { Injectable, type OnModuleDestroy } from "@nestjs/common";
import { chatChangedSchema } from "@ollu/contracts";
import { Redis } from "ioredis";
import { z } from "zod";
import { AppConfig } from "../../config/config.module.js";

const change = chatChangedSchema.extend({ tab: z.string() });

@Injectable()
export class ChatNotifications implements OnModuleDestroy {
  private readonly channel;
  private readonly publisher;
  private readonly subscriber;

  constructor(config: AppConfig) {
    this.channel = `${config.presenceNamespace}:chat`;
    this.publisher = new Redis(config.redisUrl, { commandTimeout: 2_000, maxRetriesPerRequest: 1 });
    this.subscriber = this.publisher.duplicate();
    for (const client of [this.publisher, this.subscriber]) client.on("error", () => {});
  }

  listen(notify: (tab: string, conversationId: string, after?: number) => void) {
    this.subscriber.on("message", (_channel, raw) => {
      try {
        const { tab, conversationId, after } = change.parse(JSON.parse(raw));
        notify(tab, conversationId, after);
      } catch {
        // Ignore invalid notifications. Message content stays in PostgreSQL.
      }
    });
    this.subscriber.on("ready", () => {
      void this.subscriber.subscribe(this.channel).catch(() => {});
    });
    if (this.subscriber.status === "ready") void this.subscriber.subscribe(this.channel).catch(() => {});
  }

  changed(tab: string, conversationId: string, after?: number) {
    return this.publisher.publish(this.channel, JSON.stringify({ tab, conversationId, after }));
  }

  onModuleDestroy() {
    this.publisher.disconnect();
    this.subscriber.disconnect();
  }
}
