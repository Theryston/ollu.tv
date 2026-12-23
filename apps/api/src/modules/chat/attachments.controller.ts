import {
  BadRequestException, Body, Controller, ForbiddenException, Header, Headers, HttpCode,
  PayloadTooLargeException, Post, ServiceUnavailableException, StreamableFile, UnprocessableEntityException, UploadedFile, UseInterceptors,
} from "@nestjs/common";
import { FileInterceptor } from "@nestjs/platform-express";
import {
  openAttachmentSchema, videoLimit, uploadAttachmentSchema,
  type ChatSendReply, type OpenAttachment, type UploadAttachment,
} from "@ollu/contracts";
import type { IncomingHttpHeaders } from "node:http";
import { ZodValidationPipe } from "../../shared/http/zod-validation.pipe.js";
import { ResolveGuestService } from "../guests/services/resolve-guest.service.js";
import { OpenAttachmentService } from "./services/open-attachment.service.js";
import { SendMessageService } from "./services/send-message.service.js";
import { VideoTooLong } from "./video.js";

@Controller("chat/attachments")
export class AttachmentsController {
  constructor(
    private readonly resolveGuest: ResolveGuestService,
    private readonly send: SendMessageService,
    private readonly openAttachment: OpenAttachmentService,
  ) {}

  @Post()
  @HttpCode(200)
  @Header("Cache-Control", "private, no-store")
  @UseInterceptors(FileInterceptor("file", { limits: { files: 1, fileSize: videoLimit + 1, fields: 5, fieldSize: 10_000 } }))
  async upload(
    @Headers() headers: IncomingHttpHeaders,
    @Body(new ZodValidationPipe(uploadAttachmentSchema)) input: UploadAttachment,
    @UploadedFile() file: { buffer: Buffer } | undefined,
  ): Promise<ChatSendReply> {
    const guest = await this.resolveGuest.execute(headers);
    if (!guest) throw new ForbiddenException();
    if (!file?.buffer.length) throw new BadRequestException();
    if (file.buffer.length > videoLimit) throw new PayloadTooLargeException();
    const { tab, ...command } = input;
    const reply = await this.send.execute({ id: guest.id, tab }, command, file.buffer)
      .catch((error: unknown) => {
        if (error instanceof VideoTooLong) throw new UnprocessableEntityException("Video exceeds two minutes");
        throw new ServiceUnavailableException();
      });
    if (reply.ok) return reply;
    if (reply.reason === "invalid") throw new BadRequestException();
    if (reply.reason === "stale") throw new ForbiddenException();
    throw new ServiceUnavailableException();
  }

  @Post("open")
  @HttpCode(200)
  @Header("Cache-Control", "private, no-store")
  @Header("X-Content-Type-Options", "nosniff")
  async open(
    @Headers() headers: IncomingHttpHeaders,
    @Body(new ZodValidationPipe(openAttachmentSchema)) input: OpenAttachment,
  ) {
    const guest = await this.resolveGuest.execute(headers);
    if (!guest) throw new ForbiddenException();
    const result = await this.openAttachment.execute({ id: guest.id, tab: input.tab }, input)
      .catch(() => { throw new ServiceUnavailableException(); });
    if (!result) throw new ForbiddenException();
    return new StreamableFile(result.data, { type: result.type });
  }
}
