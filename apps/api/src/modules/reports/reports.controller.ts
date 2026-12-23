import { submitReportSchema, type SubmitReport } from "@ollu/contracts";
import { ZodValidationPipe } from "../../shared/http/zod-validation.pipe.js";
import { Body, HttpCode, Post, Controller, ForbiddenException, Get, Header, Headers } from "@nestjs/common";
import type { IncomingHttpHeaders } from "node:http";
import { ResolveGuestService } from "../guests/services/resolve-guest.service.js";
import { SubmitReportService } from "./services/submit-report.service.js";
import { ListConversationsService } from "./services/list-conversations.service.js";

@Controller("reports")
export class ReportsController {
  constructor(
    private readonly resolve: ResolveGuestService,
    private readonly submit: SubmitReportService,
    private readonly list: ListConversationsService,
  ) {}

  @Get("conversations")
  @Header("Cache-Control", "private, no-store")
  async conversations(@Headers() headers: IncomingHttpHeaders) {
    const guest = await this.resolve.execute(headers);
    if (!guest) throw new ForbiddenException();
    return this.list.execute(guest.id);
  }

  @Post()
  @HttpCode(200)
  @Header("Cache-Control", "private, no-store")
  async report(
    @Headers() headers: IncomingHttpHeaders,
    @Body(new ZodValidationPipe(submitReportSchema)) input: SubmitReport,
  ) {
    const guest = await this.resolve.execute(headers);
    if (!guest) throw new ForbiddenException();
    return this.submit.execute(guest.id, input);
  }
}
