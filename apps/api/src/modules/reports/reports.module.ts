import { SignalsModule } from "../signals/signals.module.js";
import { ReviewReporterService } from "./services/review-reporter.service.js";
import { ListReportsService } from "./services/list-reports.service.js";
import { AdminModule } from "../admin/admin.module.js";
import { ReportQueueController } from "./report-queue.controller.js";
import { MatchmakingModule } from "../matchmaking/matchmaking.module.js";
import { Module } from "@nestjs/common";
import { GuestsModule } from "../guests/guests.module.js";
import { ReportsController } from "./reports.controller.js";
import { ReportsPersistenceModule } from "./reports-persistence.module.js";
import { SubmitReportService } from "./services/submit-report.service.js";
import { ListConversationsService } from "./services/list-conversations.service.js";

@Module({
  imports: [SignalsModule, AdminModule, MatchmakingModule, ReportsPersistenceModule, GuestsModule],
  controllers: [ReportQueueController, ReportsController],
  providers: [ReviewReporterService, ListReportsService, SubmitReportService, ListConversationsService],
})
export class ReportsModule {}
