import { Module } from "@nestjs/common";
import { CountryRoomController } from "./country-room.controller.js";
import { ResolveVisitorCountryService } from "./services/resolve-visitor-country.service.js";
import { SuggestCountryRoomService } from "./services/suggest-country-room.service.js";

@Module({
  controllers: [CountryRoomController],
  providers: [ResolveVisitorCountryService, SuggestCountryRoomService],
})
export class CountryRoomModule {}
