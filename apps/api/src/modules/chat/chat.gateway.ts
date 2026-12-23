import { type OnGatewayInit, SubscribeMessage, WebSocketGateway } from "@nestjs/websockets";
import { acknowledgeMessagesSchema, type AcknowledgeMessagesReply, chatHistorySchema, chatSendSchema, type ChatHistoryReply, type ChatSendReply } from "@ollu/contracts";
import type { Server } from "socket.io";
import type { Visitor } from "../presence/presence.gateway.js";
import { ChatNotifications } from "./chat-notifications.js";
import { AcknowledgeMessagesService } from "./services/acknowledge-messages.service.js";
import { ReadChatService } from "./services/read-chat.service.js";
import { SendMessageService } from "./services/send-message.service.js";

@WebSocketGateway({ transports: ["websocket"] })
export class ChatGateway implements OnGatewayInit {
  constructor(
    private readonly notifications: ChatNotifications,
    private readonly sendMessage: SendMessageService,
    private readonly readChat: ReadChatService,
    private readonly acknowledgeMessages: AcknowledgeMessagesService,
  ) {}

  afterInit(server: Server) {
    this.notifications.listen((tab, conversationId, after) => {
      // The target must still authorize a history read before receiving any private content.
      server.sockets.sockets.get(tab)?.emit("chat:changed", { conversationId, after });
    });
  }

  @SubscribeMessage("chat:send")
  async send(socket: Visitor, input: unknown): Promise<ChatSendReply> {
    const command = chatSendSchema.safeParse(input);
    if (!command.success || !socket.data.revision) return { ok: false, reason: "invalid" };
    try {
      return await this.sendMessage.execute({ id: socket.data.guestId, tab: socket.id }, command.data);
    } catch {
      return { ok: false, reason: "unavailable" };
    }
  }

  @SubscribeMessage("chat:receipt")
  async receipt(socket: Visitor, input: unknown): Promise<AcknowledgeMessagesReply> {
    const command = acknowledgeMessagesSchema.safeParse(input);
    if (!command.success || !socket.data.revision) return { ok: false, reason: "invalid" };
    try {
      return await this.acknowledgeMessages.execute({ id: socket.data.guestId, tab: socket.id }, command.data);
    } catch {
      return { ok: false, reason: "unavailable" };
    }
  }

  @SubscribeMessage("chat:history")
  async history(socket: Visitor, input: unknown): Promise<ChatHistoryReply> {
    const command = chatHistorySchema.safeParse(input);
    if (!command.success || !socket.data.revision) return { ok: false, reason: "invalid" };
    try {
      return await this.readChat.execute({ id: socket.data.guestId, tab: socket.id }, command.data);
    } catch {
      return { ok: false, reason: "unavailable" };
    }
  }
}
