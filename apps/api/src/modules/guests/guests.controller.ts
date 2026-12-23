import { Body, Controller, Header, Headers, HttpCode, Post, Req, Res } from "@nestjs/common";
import {
  ageConfirmationSchema, sessionRequestSchema, type AgeConfirmation,
  type ConfirmedGuestSession, type GuestRecognition, type OpenGuestSession,
} from "@ollu/contracts";
import { stringifySetCookie } from "cookie";
import type { IncomingHttpHeaders, IncomingMessage, ServerResponse } from "node:http";
import { AppConfig } from "../../config/config.module.js";
import { ZodValidationPipe } from "../../shared/http/zod-validation.pipe.js";
import { ConfirmAgeService } from "./services/confirm-age.service.js";
import { OpenSessionService } from "./services/open-session.service.js";
import { guestCookie } from "./services/resolve-guest.service.js";

@Controller("guest")
export class GuestsController {
  constructor(
    private readonly openSession: OpenSessionService,
    private readonly confirmAge: ConfirmAgeService,
    private readonly config: AppConfig,
  ) {}

  @Post("session")
  @HttpCode(200)
  @Header("Cache-Control", "private, no-store")
  async session(
    @Req() request: IncomingMessage,
    @Res({ passthrough: true }) response: ServerResponse,
    @Body(new ZodValidationPipe(sessionRequestSchema))
    recognition?: GuestRecognition,
  ): Promise<OpenGuestSession> {
    return this.openSession.execute(request, recognition, token => {
      response.setHeader("Set-Cookie", stringifySetCookie({
        name: guestCookie,
        value: token,
        path: "/",
        httpOnly: true,
        sameSite: "strict",
        secure: this.config.webOrigin.startsWith("https://"),
        maxAge: 365 * 24 * 60 * 60,
      }));
    });
  }

  @Post("confirm-age")
  @HttpCode(200)
  @Header("Cache-Control", "private, no-store")
  async confirm(
    @Headers() headers: IncomingHttpHeaders,
    @Body(new ZodValidationPipe(ageConfirmationSchema)) declaration: AgeConfirmation,
  ): Promise<ConfirmedGuestSession> {
    await this.confirmAge.execute(headers);
    return { status: "ready", ageConfirmed: declaration.ageConfirmed };
  }
}
