import { AdminTokens } from "./admin-tokens.js";
import { RefreshSessionService } from "./services/refresh-session.service.js";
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
  providers: [AdminTokens, RefreshSessionService, AdminRepository, AdminGuard, SignInService, SignOutService],
  controllers: [AdminController],
  exports: [AdminTokens, AdminGuard, AdminRepository],
})
export class AdminModule {}
