import { SubscribeMessage, WebSocketGateway } from "@nestjs/websockets";
import { callSyncSchema, type CallReply } from "@ollu/contracts";
import type { Visitor } from "../presence/presence.gateway.js";
import { SyncCallService } from "./services/sync-call.service.js";

@WebSocketGateway({ transports: ["websocket"] })
export class CallsGateway {
  constructor(private readonly sync: SyncCallService) {}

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
