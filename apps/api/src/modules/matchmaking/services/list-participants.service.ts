import { Injectable } from "@nestjs/common";
import { ReportsRepository } from "../../reports/reports.repository.js";
import { MatchmakingRepository } from "../matchmaking.repository.js";

@Injectable()
export class ListParticipantsService {
  constructor(private readonly matches: MatchmakingRepository, private readonly reports: ReportsRepository) {}

  async execute() {
    const ids = await this.matches.participants();
    // Reuse the namespace's access sweep to recover a worker lost after committing a Report.
    if (ids.length) {
      try {
        for (const { reporterId, conversationId } of await this.reports.pendingDepartures(ids)) {
          await this.matches.endReported(reporterId, conversationId);
        }
      } catch {
        // Retry on the next sweep without skipping independent access checks.
      }
    }
    return ids;
  }
}
