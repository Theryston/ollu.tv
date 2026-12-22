import { Module } from "@nestjs/common";
import { HealthController } from "./health.controller.js";
import { CheckReadinessService } from "./services/check-readiness.service.js";

@Module({
  controllers: [HealthController],
  providers: [CheckReadinessService],
})
export class HealthModule {}
