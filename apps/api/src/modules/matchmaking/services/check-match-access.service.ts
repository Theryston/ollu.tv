import { Injectable } from "@nestjs/common";
import { AppConfig } from "../../../config/config.module.js";
import { CheckGuestAccessService } from "../../guests/services/check-guest-access.service.js";

@Injectable()
export class CheckMatchAccessService {
  constructor(
    private readonly config: AppConfig,
    private readonly guests: CheckGuestAccessService,
  ) {}

  // Only the server's queue and reservation records supply these IDs. Both
  // transitions also verify the live Redis lease before accepting a visitor.
  execute(id: string) {
    if (id.startsWith("simulation:")) return this.config.localSimulation;
    return this.guests.execute(id, true);
  }
}
