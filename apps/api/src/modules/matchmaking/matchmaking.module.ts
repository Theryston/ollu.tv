import { Module } from "@nestjs/common";
import { GuestsModule } from "../guests/guests.module.js";
import { MatchmakingRepository } from "./matchmaking.repository.js";
import { CancelSearchService } from "./services/cancel-search.service.js";
import { PublishMatchesService } from "./services/publish-matches.service.js";
import { StartSearchService } from "./services/start-search.service.js";

@Module({
  imports: [GuestsModule],
  providers: [MatchmakingRepository, StartSearchService, CancelSearchService, PublishMatchesService],
  exports: [StartSearchService, CancelSearchService, PublishMatchesService],
})
export class MatchmakingModule {}
