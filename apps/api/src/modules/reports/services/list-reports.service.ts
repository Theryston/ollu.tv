import { Injectable } from "@nestjs/common";
import type { QueuedReport } from "@ollu/contracts";
import { SignalsRepository } from "../../signals/signals.repository.js";
import { ReportsRepository } from "../reports.repository.js";

function guestsSharingSignals(guests: string[], signals: Map<string, string[]>) {
  const firstGuest = new Map<string, string>();
  const flagged = new Set<string>();
  for (const guest of new Set(guests)) {
    for (const signal of signals.get(guest) ?? []) {
      const first = firstGuest.get(signal);
      if (first) {
        flagged.add(first);
        flagged.add(guest);
      } else {
        firstGuest.set(signal, guest);
      }
    }
  }
  return flagged;
}

@Injectable()
export class ListReportsService {
  constructor(
    private readonly reports: ReportsRepository,
    private readonly signals: SignalsRepository,
  ) {}

  async execute(): Promise<QueuedReport[]> {
    const rows = await this.reports.queue();
    const reported = rows.map((row) => row.reportedId);
    const reporters = rows.map((row) => row.reporterId);
    const active = await this.signals.active([...reported, ...reporters]);
    const repeat = guestsSharingSignals(reported, active);
    const overlap = guestsSharingSignals(reporters, active);
    return rows.map(({ createdAt, ...report }) => ({
      ...report,
      submittedAt: createdAt.getTime(),
      possibleRepeatAbuse: repeat.has(report.reportedId),
      possibleReporterOverlap: overlap.has(report.reporterId),
    }));
  }
}
