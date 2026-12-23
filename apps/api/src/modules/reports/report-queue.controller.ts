import { ListReportsService } from "./services/list-reports.service.js";
import { ReviewReporterService } from "./services/review-reporter.service.js";
import { adminIdSchema, reportReviewSchema, type ReportReview } from "@ollu/contracts";
import { ZodValidationPipe } from "../../shared/http/zod-validation.pipe.js";
import { Body, Controller, Get, HttpCode, Param, Post, Req, UseGuards } from "@nestjs/common";
import { AdminGuard, type AdminRequest } from "../admin/admin.guard.js";

@Controller("admin/reports")
@UseGuards(AdminGuard)
export class ReportQueueController {
  constructor(private readonly reports: ListReportsService, private readonly review: ReviewReporterService) {}

  @Post(":id/eligibility")
  @HttpCode(200)
  decide(
    @Param(new ZodValidationPipe(adminIdSchema)) params: { id: string },
    @Body(new ZodValidationPipe(reportReviewSchema)) input: ReportReview,
    @Req() request: AdminRequest,
  ) {
    return this.review.execute(params.id, request.adminAccountId, input);
  }

  @Get()
  list() {
    return this.reports.execute();
  }
}
