import { AppealsModule } from "./modules/appeals/appeals.module.js";
import { ReviewsModule } from "./modules/reviews/reviews.module.js";
import { AdminModule } from "./modules/admin/admin.module.js";
import { Module } from "@nestjs/common";
import { ConfigModule } from "./config/config.module.js";
import { CallsModule } from "./modules/calls/calls.module.js";
import { ChatModule } from "./modules/chat/chat.module.js";
import { ConversationsModule } from "./modules/conversations/conversations.module.js";
import { CountryRoomModule } from "./modules/country-room/country-room.module.js";
import { DatabaseModule } from "./modules/database/database.module.js";
import { HealthModule } from "./modules/health/health.module.js";
import { MatchmakingModule } from "./modules/matchmaking/matchmaking.module.js";
import { PresenceModule } from "./modules/presence/presence.module.js";
import { ReportsModule } from "./modules/reports/reports.module.js";

@Module({
  imports: [AppealsModule, ReviewsModule, ReportsModule, ConfigModule, AdminModule, DatabaseModule, ConversationsModule, CountryRoomModule, HealthModule, MatchmakingModule, PresenceModule, ChatModule, CallsModule],
})
export class AppModule {}
