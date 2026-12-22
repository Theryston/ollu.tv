import { Module } from "@nestjs/common";
import { ConfigModule } from "./config/config.module.js";
import { CountryRoomModule } from "./modules/country-room/country-room.module.js";
import { DatabaseModule } from "./modules/database/database.module.js";
import { HealthModule } from "./modules/health/health.module.js";
import { UsersModule } from "./modules/users/users.module.js";

@Module({
  imports: [ConfigModule, DatabaseModule, CountryRoomModule, HealthModule, UsersModule],
})
export class AppModule {}
