import { Injectable, type OnModuleDestroy, type OnModuleInit } from "@nestjs/common";
import { AppConfig } from "../../config/config.module.js";
import { CallsRepository } from "./calls.repository.js";
import { AdvanceCallService } from "./services/advance-call.service.js";

@Injectable()
export class CallsWorker implements OnModuleInit, OnModuleDestroy {
  private timer?: NodeJS.Timeout;

  constructor(
    private readonly calls: CallsRepository,
    private readonly config: AppConfig,
    private readonly advance: AdvanceCallService,
  ) {}

  onModuleInit() {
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
  }
}
