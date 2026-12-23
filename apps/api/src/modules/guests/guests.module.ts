import { Module } from "@nestjs/common";
import { RateLimitsModule } from "../rate-limits/rate-limits.module.js";
import { UsersModule } from "../users/users.module.js";
import { GuestsController } from "./guests.controller.js";
import { CheckGuestAccessService } from "./services/check-guest-access.service.js";
import { ConfirmAgeService } from "./services/confirm-age.service.js";
import { OpenSessionService } from "./services/open-session.service.js";
import { ResolveGuestService } from "./services/resolve-guest.service.js";

@Module({
  imports: [UsersModule, RateLimitsModule],
  controllers: [GuestsController],
  providers: [OpenSessionService, ResolveGuestService, CheckGuestAccessService, ConfirmAgeService],
  exports: [ResolveGuestService, CheckGuestAccessService],
})
export class GuestsModule {}
