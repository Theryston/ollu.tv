import { EndReportedMatchService } from "../../matchmaking/services/end-reported-match.service.js";
import { ForbiddenException, GoneException, Injectable } from "@nestjs/common";
import type { SubmitReport } from "@ollu/contracts";
import { ReportsRepository } from "../reports.repository.js";

@Injectable()
export class SubmitReportService {
  constructor(private readonly reports: ReportsRepository, private readonly endMatch: EndReportedMatchService) {}

  async execute(guestId: string, input: SubmitReport) {
    const saved = await this.reports.save(guestId, input);
    if (saved === "expired") throw new GoneException();
    if (!saved) throw new ForbiddenException();
    await this.endMatch.execute(guestId, saved.conversationId);
    return { status: "saved" } as const;
  }
}
