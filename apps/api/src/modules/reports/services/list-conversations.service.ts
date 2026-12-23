import { Injectable } from "@nestjs/common";
import { ReportsRepository } from "../reports.repository.js";

@Injectable()
export class ListConversationsService {
  constructor(private readonly reports: ReportsRepository) {}

  execute(guestId: string) {
    return this.reports.list(guestId);
  }
}
