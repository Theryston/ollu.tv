import { Module } from "@nestjs/common";
import { UsersModule } from "../users/users.module.js";
import { GuestsController } from "./guests.controller.js";
import { CheckGuestAccessService } from "./services/check-guest-access.service.js";
import { OpenSessionService } from "./services/open-session.service.js";
import { ResolveGuestService } from "./services/resolve-guest.service.js";

@Module({
  imports: [UsersModule],
  controllers: [GuestsController],
  providers: [OpenSessionService, ResolveGuestService, CheckGuestAccessService],
  exports: [ResolveGuestService, CheckGuestAccessService],
})
export class GuestsModule {}
