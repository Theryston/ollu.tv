import { Body, Controller, Get, Header, Headers, HttpCode, Post, UseGuards } from "@nestjs/common";
import { submitAppealSchema, type SubmitAppeal } from "@ollu/contracts";
import type { IncomingHttpHeaders } from "node:http";
import { ZodValidationPipe } from "../../shared/http/zod-validation.pipe.js";
import { AdminGuard } from "../admin/admin.guard.js";
import { ListAppealsService } from "./services/list-appeals.service.js";
import { SubmitAppealService } from "./services/submit-appeal.service.js";

@Controller()
export class AppealsController {
  constructor(private readonly submit: SubmitAppealService, private readonly list: ListAppealsService) {}

  @Post("guest/appeals")
  @HttpCode(200)
  @Header("Cache-Control", "private, no-store")
  appeal(@Headers() headers: IncomingHttpHeaders, @Body(new ZodValidationPipe(submitAppealSchema)) input: SubmitAppeal) {
    return this.submit.execute(headers, input);
  }

  @Get("admin/appeals")
  @UseGuards(AdminGuard)
  pending() {
    return this.list.execute();
  }
}
