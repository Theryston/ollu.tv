import { Module } from "@nestjs/common";
import { MatchmakingModule } from "../matchmaking/matchmaking.module.js";
import { ChatNotifications } from "./chat-notifications.js";
import { ChatGateway } from "./chat.gateway.js";
import { ChatRepository } from "./chat.repository.js";
import { ReadChatService } from "./services/read-chat.service.js";
import { SendMessageService } from "./services/send-message.service.js";

@Module({
  imports: [MatchmakingModule],
  providers: [ChatNotifications, ChatGateway, ChatRepository, ReadChatService, SendMessageService],
})
export class ChatModule {}
