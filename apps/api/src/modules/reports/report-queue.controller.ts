import { ListReportsService } from "./services/list-reports.service.js";
import { Controller, Get, UseGuards } from "@nestjs/common";
import { AdminGuard } from "../admin/admin.guard.js";

@Controller("admin/reports")
@UseGuards(AdminGuard)
export class ReportQueueController {
  constructor(private readonly reports: ListReportsService) {}

  @Get()
  list() {
    return this.reports.execute();
  }
}
