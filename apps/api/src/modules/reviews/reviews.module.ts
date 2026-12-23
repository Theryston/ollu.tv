import { ManageBansService } from "./services/manage-bans.service.js";
import { ReviewMediaService } from "./services/review-media.service.js";
import { ReviewHistoryService } from "./services/review-history.service.js";
import { Module } from "@nestjs/common";
import { AdminModule } from "../admin/admin.module.js";
import { DatabaseModule } from "../database/database.module.js";
import { ReviewsController } from "./reviews.controller.js";
import { ReviewsRepository } from "./reviews.repository.js";
import { ListVisitorsService } from "./services/list-visitors.service.js";
import { ReadVisitorService } from "./services/read-visitor.service.js";

@Module({
  imports: [AdminModule, DatabaseModule],
  controllers: [ReviewsController],
  providers: [ManageBansService, ReviewMediaService, ReviewHistoryService, ReviewsRepository, ListVisitorsService, ReadVisitorService],
})
export class ReviewsModule {}
