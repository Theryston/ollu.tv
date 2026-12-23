import { ForbiddenException, Injectable, UnauthorizedException, type CanActivate, type ExecutionContext } from "@nestjs/common";
import { parseCookie } from "cookie";
import { createHash } from "node:crypto";
import type { IncomingMessage, ServerResponse } from "node:http";
import { AppConfig } from "../../config/config.module.js";
import { AdminRepository } from "./admin.repository.js";

export const adminCookie = "ollu.admin";
export function sessionHash(token: string) {
  return createHash("sha256").update(token).digest("hex");
}

@Injectable()
export class AdminGuard implements CanActivate {
  constructor(private readonly repository: AdminRepository, private readonly config: AppConfig) {}

  async canActivate(context: ExecutionContext) {
    const http = context.switchToHttp();
    http.getResponse<ServerResponse>().setHeader("Cache-Control", "private, no-store");
    const { origin, cookie } = http.getRequest<IncomingMessage>().headers;
    if (origin !== undefined && !this.config.webOrigins.includes(origin)) throw new ForbiddenException();
    const token = parseCookie(cookie ?? "")[adminCookie];
    if (!token || !await this.repository.authorize(sessionHash(token))) throw new UnauthorizedException();
    return true;
  }
}
