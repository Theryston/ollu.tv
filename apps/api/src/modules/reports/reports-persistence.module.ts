import { SignalsModule } from "../signals/signals.module.js";
import { Module } from "@nestjs/common";
import { ReportsRepository } from "./reports.repository.js";

@Module({
  imports: [SignalsModule],
  providers: [ReportsRepository],
  exports: [ReportsRepository],
})
export class ReportsPersistenceModule {}
