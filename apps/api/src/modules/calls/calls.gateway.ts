import type { OnModuleDestroy, OnModuleInit } from "@nestjs/common";
import { SubscribeMessage, WebSocketGateway } from "@nestjs/websockets";
import { callSyncSchema, type CallReply } from "@ollu/contracts";
import { AppConfig } from "../../config/config.module.js";
import type { Visitor } from "../presence/presence.gateway.js";
import { CallsRepository } from "./calls.repository.js";
import { AdvanceCallService } from "./services/advance-call.service.js";
import { SyncCallService } from "./services/sync-call.service.js";

@WebSocketGateway({ transports: ["websocket"] })
export class CallsGateway implements OnModuleInit, OnModuleDestroy {
  private timer?: NodeJS.Timeout;

  constructor(
    private readonly calls: CallsRepository,
    private readonly config: AppConfig,
    private readonly advance: AdvanceCallService,
    private readonly sync: SyncCallService,
  ) {}

  onModuleInit() {
    this.timer = setInterval(() => {
      void this.calls.lease(this.config.presenceNamespace).then((pending) =>
        Promise.allSettled(pending.map(call => this.advance.execute(call))),
      ).catch(() => {
        // Transient outages expire browser approvals. Lease abandoned work again after recovery.
      });
    }, 250);
  }

  onModuleDestroy() {
    clearInterval(this.timer);
  }

  @SubscribeMessage("call:sync")
  async update(socket: Visitor, input: unknown): Promise<CallReply> {
    const parsed = callSyncSchema.safeParse(input);
    if (!parsed.success || !socket.data.revision || !socket.connected) return { ok: false, reason: "invalid" };
    try {
      return await this.sync.execute({ id: socket.data.guestId, tab: socket.id }, parsed.data);
    } catch {
      return { ok: false, reason: "unavailable" };
    }
  }
}
