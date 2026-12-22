import { Module } from "@nestjs/common";
import { GeolocationModule } from "../geolocation/geolocation.module.js";
import { GuestsModule } from "../guests/guests.module.js";
import { MatchmakingModule } from "../matchmaking/matchmaking.module.js";
import { PresenceController } from "./presence.controller.js";
import { CheckPresenceTabService } from "./services/check-presence-tab.service.js";
import { PresenceGateway } from "./presence.gateway.js";
import { PresenceRepository } from "./presence.repository.js";
import { EnableLocalSimulationService } from "./services/enable-local-simulation.service.js";
import { SelectGroupService } from "./services/select-group.service.js";

@Module({
  imports: [GuestsModule, GeolocationModule, MatchmakingModule],
  controllers: [PresenceController],
  providers: [PresenceRepository, CheckPresenceTabService, SelectGroupService, EnableLocalSimulationService, PresenceGateway],
})
export class PresenceModule {}
