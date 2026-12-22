import { Controller, Get, Header, ServiceUnavailableException } from "@nestjs/common";
import { CheckReadinessService } from "./services/check-readiness.service.js";

@Controller("health")
export class HealthController {
  constructor(private readonly checkReadiness: CheckReadinessService) {}

  @Get("ready")
  @Header("Cache-Control", "no-store")
  async readiness() {
    if (!await this.checkReadiness.execute()) {
      throw new ServiceUnavailableException({ status: "unavailable" });
    }
    return { status: "ready" };
  }
}
