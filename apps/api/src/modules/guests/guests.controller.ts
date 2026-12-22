import { Controller, Header, Headers, HttpCode, Post, Res } from "@nestjs/common";
import type { GuestSession } from "@ollu/contracts";
import { stringifySetCookie } from "cookie";
import type { IncomingHttpHeaders, ServerResponse } from "node:http";
import { AppConfig } from "../../config/config.module.js";
import { OpenSessionService } from "./services/open-session.service.js";
import { guestCookie } from "./services/resolve-guest.service.js";

@Controller("guest")
export class GuestsController {
  constructor(
    private readonly openSession: OpenSessionService,
    private readonly config: AppConfig,
  ) {}

  @Post("session")
  @HttpCode(200)
  @Header("Cache-Control", "private, no-store")
  async session(
    @Headers() headers: IncomingHttpHeaders,
    @Res({ passthrough: true }) response: ServerResponse,
  ): Promise<GuestSession> {
    const token = await this.openSession.execute(headers);
    if (token) {
      response.setHeader("Set-Cookie", stringifySetCookie({
        name: guestCookie,
        value: token,
        path: "/",
        httpOnly: true,
        sameSite: "strict",
        secure: this.config.webOrigin.startsWith("https://"),
        maxAge: 365 * 24 * 60 * 60,
      }));
    }
    return { status: "ready" };
  }
}
