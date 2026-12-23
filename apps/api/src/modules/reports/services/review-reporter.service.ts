import { Injectable } from "@nestjs/common";
import type { ReportReview } from "@ollu/contracts";
import { ReportsRepository } from "../reports.repository.js";

@Injectable()
export class ReviewReporterService {
  constructor(private readonly reports: ReportsRepository) {}

  execute(id: string, accountId: string, review: ReportReview) {
    return this.reports.review(id, accountId, review.decision);
  }
}
