import { Injectable, UnauthorizedException } from "@nestjs/common";
import { AdminRepository } from "../admin.repository.js";
import { AdminTokens, sessionHash } from "../admin-tokens.js";

@Injectable()
export class RefreshSessionService {
  constructor(private readonly repository: AdminRepository, private readonly tokens: AdminTokens) {}

  async execute(current?: string) {
    if (!current) throw new UnauthorizedException();
    const refresh = this.tokens.refreshToken();
    const accountId = await this.repository.authorize(sessionHash(current), sessionHash(refresh));
    if (!accountId) throw new UnauthorizedException();
    return this.tokens.issue(accountId, refresh);
  }
}
