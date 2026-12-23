import { Module } from "@nestjs/common";
import { ConfigModule } from "../../config/config.module.js";
import { DatabaseModule } from "../database/database.module.js";
import { RateLimitsModule } from "../rate-limits/rate-limits.module.js";
import { AdminController } from "./admin.controller.js";
import { AdminGuard } from "./admin.guard.js";
import { AdminRepository } from "./admin.repository.js";
import { SignInService } from "./services/sign-in.service.js";
import { SignOutService } from "./services/sign-out.service.js";

@Module({
  imports: [ConfigModule, DatabaseModule, RateLimitsModule],
  providers: [AdminRepository, AdminGuard, SignInService, SignOutService],
  controllers: [AdminController],
  exports: [AdminGuard, AdminRepository],
})
export class AdminModule {}
