import { ReviewMediaService } from "./services/review-media.service.js";
import { ReviewHistoryService } from "./services/review-history.service.js";
import { ManageBansService } from "./services/manage-bans.service.js";
import { Body, Post, HttpCode, Controller, Get, Param, StreamableFile, Header, Req, Query, UseGuards } from "@nestjs/common";
import { banDecisionSchema, type BanDecision, adminIdSchema, adminMediaSchema, adminVisitorQuerySchema, type AdminVisitorQuery } from "@ollu/contracts";
import { ZodValidationPipe } from "../../shared/http/zod-validation.pipe.js";
import { AdminGuard, type AdminRequest } from "../admin/admin.guard.js";
import { ListVisitorsService } from "./services/list-visitors.service.js";
import { ReadVisitorService } from "./services/read-visitor.service.js";

@Controller("admin")
@UseGuards(AdminGuard)
export class ReviewsController {
  constructor(
    private readonly bans: ManageBansService,
    private readonly list: ListVisitorsService,
    private readonly read: ReadVisitorService,
    private readonly media: ReviewMediaService,
    private readonly history: ReviewHistoryService,
  ) {}

  @Get("visitors")
  visitors(@Query(new ZodValidationPipe(adminVisitorQuerySchema)) query: AdminVisitorQuery) {
    return this.list.execute(query);
  }

  @Get("visitors/:id")
  visitor(@Param(new ZodValidationPipe(adminIdSchema)) params: { id: string }) {
    return this.read.execute(params.id);
  }

  @Get("visitors/:id/bans")
  banHistory(@Param(new ZodValidationPipe(adminIdSchema)) params: { id: string }) {
    return this.bans.execute(params.id);
  }

  @Post("visitors/:id/bans")
  @HttpCode(200)
  changeBan(
    @Param(new ZodValidationPipe(adminIdSchema)) params: { id: string },
    @Body(new ZodValidationPipe(banDecisionSchema)) decision: BanDecision,
    @Req() request: AdminRequest,
  ) {
    return this.bans.execute(params.id, { accountId: request.adminAccountId, decision });
  }

  @Get("conversations/:id")
  conversation(@Param(new ZodValidationPipe(adminIdSchema)) params: { id: string }, @Req() request: AdminRequest) {
    return this.history.execute(params.id, request.adminAccountId);
  }

  @Get("conversations/:id/attachments/:mediaId")
  @Header("X-Content-Type-Options", "nosniff")
  async attachment(
    @Param(new ZodValidationPipe(adminMediaSchema)) params: { id: string; mediaId: string }, @Req() request: AdminRequest,
  ) {
    const { stream, type, length } = await this.media.execute(request.adminAccountId, "attachment", params);
    return new StreamableFile(stream, { type, length });
  }

  @Get("conversations/:id/recordings/:mediaId")
  @Header("X-Content-Type-Options", "nosniff")
  async recording(
    @Param(new ZodValidationPipe(adminMediaSchema)) params: { id: string; mediaId: string }, @Req() request: AdminRequest,
  ) {
    const { stream, type, length } = await this.media.execute(request.adminAccountId, "recording", params);
    return new StreamableFile(stream, { type, length });
  }
}
