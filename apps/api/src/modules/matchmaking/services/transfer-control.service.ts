import { ForbiddenException, Injectable } from "@nestjs/common";
import { CheckGuestAccessService } from "../../guests/services/check-guest-access.service.js";
import { MatchmakingRepository } from "../matchmaking.repository.js";

@Injectable()
export class TransferControlService {
  constructor(
    private readonly matches: MatchmakingRepository,
    private readonly access: CheckGuestAccessService,
  ) {}

  async execute(id: string, tab: string, version: number) {
    if (!await this.access.execute(id, true)) throw new ForbiddenException();
    return this.matches.transfer(id, tab, version);
  }
}
