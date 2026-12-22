import { Module } from "@nestjs/common";
import { CountryRoomController } from "./country-room.controller.js";
import { GeolocationModule } from "../geolocation/geolocation.module.js";
import { SuggestCountryRoomService } from "./services/suggest-country-room.service.js";

@Module({
  imports: [GeolocationModule],
  controllers: [CountryRoomController],
  providers: [SuggestCountryRoomService],
})
export class CountryRoomModule {}
