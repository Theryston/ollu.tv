import { Module } from "@nestjs/common";
import { GuestsModule } from "../guests/guests.module.js";
import { PendingUploads } from "./pending-uploads.js";
import { AttachmentStorage } from "./attachment-storage.js";
import { AttachmentsController } from "./attachments.controller.js";
import { FinishOpeningService } from "./services/finish-opening.service.js";
import { ReserveAttachmentService } from "./services/reserve-attachment.service.js";
import { OpenAttachmentService } from "./services/open-attachment.service.js";
import { MatchmakingModule } from "../matchmaking/matchmaking.module.js";
import { ChatNotifications } from "./chat-notifications.js";
import { ChatGateway } from "./chat.gateway.js";
import { ChatRepository } from "./chat.repository.js";
import { AcknowledgeMessagesService } from "./services/acknowledge-messages.service.js";
import { ReadChatService } from "./services/read-chat.service.js";
import { SendMessageService } from "./services/send-message.service.js";

@Module({
  imports: [MatchmakingModule, GuestsModule],
  controllers: [AttachmentsController],
  providers: [
    PendingUploads, AttachmentStorage, FinishOpeningService, ReserveAttachmentService, OpenAttachmentService,
    ChatNotifications, ChatGateway, ChatRepository,
    AcknowledgeMessagesService, ReadChatService, SendMessageService,
  ],
})
export class ChatModule {}
