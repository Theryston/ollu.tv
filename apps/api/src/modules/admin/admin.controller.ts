import { Body, Controller, ForbiddenException, Get, Header, HttpCode, Post, Req, Res, UseGuards } from "@nestjs/common";
import { adminLoginSchema, type AdminLogin, type AdminSession } from "@ollu/contracts";
import { parseCookie, stringifySetCookie } from "cookie";
import type { IncomingMessage, ServerResponse } from "node:http";
import { AppConfig } from "../../config/config.module.js";
import { ZodValidationPipe } from "../../shared/http/zod-validation.pipe.js";
import { accessSeconds, adminCookie, refreshCookie } from "./admin-tokens.js";
import { RefreshSessionService } from "./services/refresh-session.service.js";
import { AdminGuard, type AdminRequest } from "./admin.guard.js";
import { SignInService } from "./services/sign-in.service.js";
import { SignOutService } from "./services/sign-out.service.js";

@Controller("admin")
export class AdminController {
  constructor(
    private readonly signIn: SignInService,
    private readonly signOut: SignOutService,
    private readonly refreshSession: RefreshSessionService,
    private readonly config: AppConfig,
  ) {}

  @Post("login")
  @HttpCode(200)
  @Header("Cache-Control", "private, no-store")
  async login(
    @Req() request: IncomingMessage,
    @Body(new ZodValidationPipe(adminLoginSchema)) credentials: AdminLogin,
    @Res({ passthrough: true }) response: ServerResponse,
  ): Promise<AdminSession> {
    this.checkOrigin(request);
    this.setCookies(response, await this.signIn.execute(credentials, request));
    return { authenticated: true };
  }

  @Post("refresh")
  @HttpCode(200)
  @Header("Cache-Control", "private, no-store")
  async refresh(
    @Req() request: IncomingMessage,
    @Res({ passthrough: true }) response: ServerResponse,
  ): Promise<AdminSession> {
    this.checkOrigin(request);
    const token = parseCookie(request.headers.cookie ?? "")[refreshCookie];
    this.setCookies(response, await this.refreshSession.execute(token));
    return { authenticated: true };
  }

  private checkOrigin({ headers }: IncomingMessage) {
    if (headers.origin !== undefined && !this.config.webOrigins.includes(headers.origin)) throw new ForbiddenException();
  }

  private setCookies(response: ServerResponse, tokens?: { access: string; refresh: string }) {
    const options = {
      httpOnly: true, path: "/", sameSite: "strict" as const,
      secure: this.config.webOrigin.startsWith("https://"),
    };
    response.setHeader("Set-Cookie", [
      stringifySetCookie({ ...options, name: adminCookie, value: tokens?.access ?? "", maxAge: tokens ? accessSeconds : 0 }),
      stringifySetCookie({ ...options, name: refreshCookie, value: tokens?.refresh ?? "", maxAge: tokens ? 12 * 3600 : 0 }),
    ]);
  }

  @Post("logout")
  @HttpCode(200)
  @UseGuards(AdminGuard)
  async logout(
    @Req() request: AdminRequest,
    @Res({ passthrough: true }) response: ServerResponse,
  ): Promise<AdminSession> {
    await this.signOut.execute(request.adminTokenHash);
    this.setCookies(response);
    return { authenticated: false };
  }

  @Get("session")
  @UseGuards(AdminGuard)
  session(): AdminSession {
    return { authenticated: true };
  }
}
