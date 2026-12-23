import { FinalizeVideoService } from "./services/finalize-video.service.js";
import { Injectable, type OnModuleDestroy, type OnModuleInit } from "@nestjs/common";
import { AppConfig } from "../../config/config.module.js";
import { CallsRepository } from "./calls.repository.js";
import { AdvanceCallService } from "./services/advance-call.service.js";

@Injectable()
export class CallsWorker implements OnModuleInit, OnModuleDestroy {
  private timer?: NodeJS.Timeout;
  private archiveTimer?: NodeJS.Timeout;
  private archiving = false;

  constructor(
    private readonly calls: CallsRepository,
    private readonly config: AppConfig,
    private readonly advance: AdvanceCallService,
    private readonly finalize: FinalizeVideoService,
  ) {}

  onModuleInit() {
    this.archiveTimer = setInterval(() => {
      if (this.archiving) return;
      this.archiving = true;
      void this.finalize.execute(this.config.presenceNamespace).catch(() => {
        // A later poll can reclaim an expired lease after database recovery.
      }).finally(() => { this.archiving = false; });
    }, 1_000);
    this.timer = setInterval(() => {
      void this.calls.lease(this.config.presenceNamespace).then((pending) =>
        Promise.allSettled(pending.map(call => this.advance.execute(call))),
      ).catch(() => {
        // Transient outages expire browser approvals. Lease abandoned work again after recovery.
      });
    }, 250);
  }

  onModuleDestroy() {
    clearInterval(this.timer);
    clearInterval(this.archiveTimer);
  }
}
