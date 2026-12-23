import { Injectable, UnauthorizedException } from "@nestjs/common";
import type { AdminLogin } from "@ollu/contracts";
import type { IncomingMessage } from "node:http";
import { RateLimitsRepository } from "../../rate-limits/rate-limits.repository.js";
import { AdminTokens, sessionHash } from "../admin-tokens.js";
import { AdminRepository } from "../admin.repository.js";
import { matchesPassword } from "../passwords.js";

@Injectable()
export class SignInService {
  constructor(private readonly repository: AdminRepository, private readonly limits: RateLimitsRepository, private readonly tokens: AdminTokens) {}

  async execute({ email, password }: AdminLogin, request: IncomingMessage) {
    await this.limits.checkSignIn(request);
    const account = await this.repository.credentials(email);
    const valid = await matchesPassword(password, account?.passwordHash);
    const token = this.tokens.refreshToken();
    if (!valid || !account || !await this.repository.signIn(account, sessionHash(token))) {
      await this.limits.failedSignIn(request);
      throw new UnauthorizedException();
    }
    return this.tokens.issue(account.id, token);
  }
}
