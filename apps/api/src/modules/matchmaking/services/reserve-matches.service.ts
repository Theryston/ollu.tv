import { Injectable, type OnModuleDestroy, type OnModuleInit } from "@nestjs/common";
import { CheckGuestAccessService } from "../../guests/services/check-guest-access.service.js";
import { MatchmakingRepository } from "../matchmaking.repository.js";

@Injectable()
export class ReserveMatchesService implements OnModuleInit, OnModuleDestroy {
  private timer?: NodeJS.Timeout;
  private busy = false;

  constructor(
    private readonly matches: MatchmakingRepository,
    private readonly access: CheckGuestAccessService,
  ) {}

  onModuleInit() {
    this.timer = setInterval(() => void this.execute(), 25);
  }

  async execute() {
    if (this.busy) return;
    this.busy = true;
    try {
      const [arrivals, candidates] = await this.matches.pending();
      if (!arrivals.length) return;
      const ids = new Set([...arrivals.map(([id]) => id), ...candidates]);
      const access = await Promise.all(Array.from(ids, async (id) => [id, await this.access.execute(id, true)] as const));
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
