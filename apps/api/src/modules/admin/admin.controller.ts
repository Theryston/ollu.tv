import { Body, Controller, ForbiddenException, Get, Header, Headers, HttpCode, Post, Req, Res, UseGuards } from "@nestjs/common";
import { adminLoginSchema, type AdminLogin, type AdminSession } from "@ollu/contracts";
import { parseCookie, stringifySetCookie } from "cookie";
import type { IncomingMessage, ServerResponse } from "node:http";
import { AppConfig } from "../../config/config.module.js";
import { ZodValidationPipe } from "../../shared/http/zod-validation.pipe.js";
import { adminCookie, AdminGuard } from "./admin.guard.js";
import { SignInService } from "./services/sign-in.service.js";
import { SignOutService } from "./services/sign-out.service.js";

@Controller("admin")
export class AdminController {
  constructor(private readonly signIn: SignInService, private readonly signOut: SignOutService, private readonly config: AppConfig) {}

  @Post("login")
  @HttpCode(200)
  @Header("Cache-Control", "private, no-store")
  async login(
    @Req() request: IncomingMessage,
    @Body(new ZodValidationPipe(adminLoginSchema)) credentials: AdminLogin,
    @Res({ passthrough: true }) response: ServerResponse,
  ): Promise<AdminSession> {
    const { headers } = request;
    if (headers.origin !== undefined && !this.config.webOrigins.includes(headers.origin)) throw new ForbiddenException();
    const token = await this.signIn.execute(credentials, request);
    this.setCookie(response, token);
    return { authenticated: true };
  }

  private setCookie(response: ServerResponse, token: string) {
    response.setHeader("Set-Cookie", stringifySetCookie({
      name: adminCookie, value: token, httpOnly: true, path: "/", sameSite: "strict",
      secure: this.config.webOrigin.startsWith("https://"), maxAge: token ? 12 * 3600 : 0,
    }));
  }

  @Post("logout")
  @HttpCode(200)
  @UseGuards(AdminGuard)
  async logout(
    @Headers("cookie") cookie: string,
    @Res({ passthrough: true }) response: ServerResponse,
  ): Promise<AdminSession> {
    await this.signOut.execute(parseCookie(cookie)[adminCookie]!);
    this.setCookie(response, "");
    return { authenticated: false };
  }

  @Get("session")
  @UseGuards(AdminGuard)
  session(): AdminSession {
    return { authenticated: true };
  }
}
