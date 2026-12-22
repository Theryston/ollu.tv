import { ForbiddenException, Injectable } from "@nestjs/common";
import { CheckGuestAccessService } from "../../guests/services/check-guest-access.service.js";

@Injectable()
export class RequireConfirmedGuestService {
  constructor(private readonly access: CheckGuestAccessService) {}

  async execute(id: string) {
    if (!await this.access.execute(id, true)) throw new ForbiddenException();
  }
}
