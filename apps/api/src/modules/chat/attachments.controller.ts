import {
  BadRequestException, Body, Controller, ForbiddenException, Header, Headers, HttpCode,
  PayloadTooLargeException, Post, ServiceUnavailableException, StreamableFile, UnprocessableEntityException, UploadedFile, UseInterceptors,
} from "@nestjs/common";
import { FileInterceptor } from "@nestjs/platform-express";
import {
  finishOpeningSchema, openAttachmentSchema, reserveAttachmentSchema, videoLimit, uploadAttachmentSchema,
  type ChatSendReply, type FinishOpening, type FinishOpeningReply, type OpenAttachment,
  type ReserveAttachment, type ReservedOpening, type UploadAttachment,
} from "@ollu/contracts";
import type { IncomingHttpHeaders } from "node:http";
import { ZodValidationPipe } from "../../shared/http/zod-validation.pipe.js";
import { ResolveGuestService } from "../guests/services/resolve-guest.service.js";
import { FinishOpeningService } from "./services/finish-opening.service.js";
import { ReserveAttachmentService } from "./services/reserve-attachment.service.js";
import { OpenAttachmentService } from "./services/open-attachment.service.js";
import { SendMessageService } from "./services/send-message.service.js";
import { VideoTooLong } from "./video.js";

@Controller("chat/attachments")
export class AttachmentsController {
  constructor(
    private readonly resolveGuest: ResolveGuestService,
    private readonly send: SendMessageService,
    private readonly reserveAttachment: ReserveAttachmentService,
    private readonly finishOpening: FinishOpeningService,
    private readonly openAttachment: OpenAttachmentService,
  ) {}

  private async actor(headers: IncomingHttpHeaders, tab: string) {
    const guest = await this.resolveGuest.execute(headers);
    if (!guest) throw new ForbiddenException();
    return { id: guest.id, tab };
  }

  @Post()
  @HttpCode(200)
  @Header("Cache-Control", "private, no-store")
  @UseInterceptors(FileInterceptor("file", { limits: { files: 1, fileSize: videoLimit + 1, fields: 6, fieldSize: 10_000 } }))
  async upload(
    @Headers() headers: IncomingHttpHeaders,
    @Body(new ZodValidationPipe(uploadAttachmentSchema)) input: UploadAttachment,
    @UploadedFile() file: { buffer: Buffer } | undefined,
  ): Promise<ChatSendReply> {
    const actor = await this.actor(headers, input.tab);
    if (!file?.buffer.length) throw new BadRequestException();
    if (file.buffer.length > videoLimit) throw new PayloadTooLargeException();
    const { clientId, pairId, conversationId, text, viewOnce } = input;
    const command = { clientId, pairId, conversationId, text };
    const reply = await this.send.execute(actor, command, file.buffer, viewOnce === "true")
      .catch((error: unknown) => {
        if (error instanceof VideoTooLong) throw new UnprocessableEntityException("Video exceeds two minutes");
        throw new ServiceUnavailableException();
      });
    if (reply.ok) return reply;
    if (reply.reason === "invalid") throw new BadRequestException();
    if (reply.reason === "stale") throw new ForbiddenException();
    throw new ServiceUnavailableException();
  }

  @Post("reserve")
  @HttpCode(200)
  @Header("Cache-Control", "private, no-store")
  async reserve(
    @Headers() headers: IncomingHttpHeaders,
    @Body(new ZodValidationPipe(reserveAttachmentSchema)) input: ReserveAttachment,
  ): Promise<ReservedOpening> {
    const actor = await this.actor(headers, input.tab);
    const result = await this.reserveAttachment.execute(actor, input)
      .catch(() => { throw new ServiceUnavailableException(); });
    if (!result) throw new ForbiddenException();
    return result;
  }

  @Post("finish")
  @HttpCode(200)
  @Header("Cache-Control", "private, no-store")
  async finish(
    @Headers() headers: IncomingHttpHeaders,
    @Body(new ZodValidationPipe(finishOpeningSchema)) input: FinishOpening,
  ): Promise<FinishOpeningReply> {
    const actor = await this.actor(headers, input.tab);
    const accepted = await this.finishOpening.execute(actor, input)
      .catch(() => { throw new ServiceUnavailableException(); });
    if (!accepted) throw new ForbiddenException();
    return { ok: true };
  }

  @Post("open")
  @HttpCode(200)
  @Header("Cache-Control", "private, no-store")
  @Header("X-Content-Type-Options", "nosniff")
  async open(
    @Headers() headers: IncomingHttpHeaders,
    @Body(new ZodValidationPipe(openAttachmentSchema)) input: OpenAttachment,
  ) {
    const actor = await this.actor(headers, input.tab);
    const result = await this.openAttachment.execute(actor, input)
      .catch(() => { throw new ServiceUnavailableException(); });
    if (!result) throw new ForbiddenException();
    return new StreamableFile(result.data, { type: result.type });
  }
}
