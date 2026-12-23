import { ForbiddenException, Injectable, UnauthorizedException, type CanActivate, type ExecutionContext } from "@nestjs/common";
import { parseCookie } from "cookie";
import type { IncomingMessage, ServerResponse } from "node:http";
import { AppConfig } from "../../config/config.module.js";
import { AdminRepository } from "./admin.repository.js";
import { adminCookie, AdminTokens } from "./admin-tokens.js";

export interface AdminRequest extends IncomingMessage {
  adminAccountId: string;
  adminTokenHash: string;
}

@Injectable()
export class AdminGuard implements CanActivate {
  constructor(
    private readonly repository: AdminRepository,
    private readonly config: AppConfig,
    private readonly tokens: AdminTokens,
  ) {}

  async canActivate(context: ExecutionContext) {
    const http = context.switchToHttp();
    http.getResponse<ServerResponse>().setHeader("Cache-Control", "private, no-store");
    const request = http.getRequest<AdminRequest>();
    const { origin, cookie } = request.headers;
    if (origin !== undefined && !this.config.webOrigins.includes(origin)) throw new ForbiddenException();
    const token = parseCookie(cookie ?? "")[adminCookie];
    if (!token) throw new UnauthorizedException();
    const { accountId, tokenHash } = await this.tokens.verify(token);
    if (await this.repository.authorize(tokenHash) !== accountId) throw new UnauthorizedException();
    request.adminAccountId = accountId;
    request.adminTokenHash = tokenHash;
    return true;
  }
}
