import { Module } from "@nestjs/common";
import { MatchmakingModule } from "../matchmaking/matchmaking.module.js";
import { CallsWorker } from "./calls.worker.js";
import { CallsGateway } from "./calls.gateway.js";
import { CallsRepository } from "./calls.repository.js";
import { LiveKit } from "./livekit.js";
import { AdvanceCallService } from "./services/advance-call.service.js";
import { SyncCallService } from "./services/sync-call.service.js";

@Module({
  imports: [MatchmakingModule],
  providers: [CallsGateway, CallsWorker, CallsRepository, LiveKit, AdvanceCallService, SyncCallService],
})
export class CallsModule {}
