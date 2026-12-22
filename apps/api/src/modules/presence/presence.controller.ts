import { Body, Controller, Header, Headers, HttpCode, Post } from "@nestjs/common";
import { presenceTabSchema, type PresenceTab, type PresenceTabCheck } from "@ollu/contracts";
import type { IncomingHttpHeaders } from "node:http";
import { ZodValidationPipe } from "../../shared/http/zod-validation.pipe.js";
import { CheckPresenceTabService } from "./services/check-presence-tab.service.js";

@Controller("presence")
export class PresenceController {
  constructor(private readonly check: CheckPresenceTabService) {}

  @Post("check-tab")
  @HttpCode(200)
  @Header("Cache-Control", "private, no-store")
  async checkTab(
    @Headers() headers: IncomingHttpHeaders,
    @Body(new ZodValidationPipe(presenceTabSchema)) { tab }: PresenceTab,
  ): Promise<PresenceTabCheck> {
    return { current: await this.check.execute(headers, tab) };
  }
}
