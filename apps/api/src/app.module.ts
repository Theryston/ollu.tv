import { Module } from "@nestjs/common";
import { CountryRoomController } from "./country-room.controller.js";
import { DatabaseService } from "./database.service.js";
import { HealthController } from "./health.controller.js";

@Module({
  controllers: [CountryRoomController, HealthController],
  providers: [DatabaseService],
})
export class AppModule {}
