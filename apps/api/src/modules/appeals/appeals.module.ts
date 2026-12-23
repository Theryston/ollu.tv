import { Module } from "@nestjs/common";
import { AdminModule } from "../admin/admin.module.js";
import { DatabaseModule } from "../database/database.module.js";
import { AppealsController } from "./appeals.controller.js";
import { AppealsRepository } from "./appeals.repository.js";
import { ListAppealsService } from "./services/list-appeals.service.js";
import { SubmitAppealService } from "./services/submit-appeal.service.js";

@Module({
  imports: [AdminModule, DatabaseModule],
  controllers: [AppealsController],
  providers: [AppealsRepository, ListAppealsService, SubmitAppealService],
})
export class AppealsModule {}
