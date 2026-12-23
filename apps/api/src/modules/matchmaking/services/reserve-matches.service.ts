import { Injectable, type OnModuleDestroy, type OnModuleInit } from "@nestjs/common";
import { MatchmakingRepository } from "../matchmaking.repository.js";
import { CheckMatchAccessService } from "./check-match-access.service.js";

@Injectable()
export class ReserveMatchesService implements OnModuleInit, OnModuleDestroy {
  private timer?: NodeJS.Timeout;
  private busy = false;

  constructor(
    private readonly matches: MatchmakingRepository,
    private readonly access: CheckMatchAccessService,
  ) {}

  onModuleInit() {
    this.timer = setInterval(() => void this.execute(), 25);
  }

  async execute() {
    if (this.busy) return;
    this.busy = true;
    try {
      const [arrivals, candidates, pending] = await this.matches.pending();
      // Retry a stopped worker's writes and finalize expiries or access loss.
      if (pending.length) await Promise.allSettled(pending.map((id) => this.matches.persist(id)));
      if (!arrivals.length) return;
      const ids = new Set([...arrivals.map(([id]) => id), ...candidates]);
      const access = await Promise.all(Array.from(ids, async (id) => [id, await this.access.execute(id)] as const));
      await this.matches.reserve(arrivals, Object.fromEntries(access));
    } catch {
      // No arrival is consumed until the reservation script commits.
    } finally {
      this.busy = false;
    }
  }

  onModuleDestroy() {
    clearInterval(this.timer);
  }
}
