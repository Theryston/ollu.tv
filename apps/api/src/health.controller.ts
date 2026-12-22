import { Controller, Get, Header, ServiceUnavailableException } from "@nestjs/common";
import { DatabaseService } from "./database.service.js";

@Controller("health")
export class HealthController {
  constructor(private readonly database: DatabaseService) {}

  @Get("ready")
  @Header("Cache-Control", "no-store")
  async readiness() {
    try {
      await this.database.ping();
    } catch {
      throw new ServiceUnavailableException({ status: "unavailable" });
    }
    return { status: "ready" };
  }
}
