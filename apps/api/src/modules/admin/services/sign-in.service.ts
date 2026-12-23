import { Injectable, UnauthorizedException } from "@nestjs/common";
import type { AdminLogin } from "@ollu/contracts";
import { randomBytes } from "node:crypto";
import type { IncomingMessage } from "node:http";
import { RateLimitsRepository } from "../../rate-limits/rate-limits.repository.js";
import { sessionHash } from "../admin.guard.js";
import { AdminRepository } from "../admin.repository.js";
import { matchesPassword } from "../passwords.js";

@Injectable()
export class SignInService {
  constructor(private readonly repository: AdminRepository, private readonly limits: RateLimitsRepository) {}

  async execute({ email, password }: AdminLogin, request: IncomingMessage) {
    await this.limits.checkSignIn(request);
    const account = await this.repository.credentials(email);
    const valid = await matchesPassword(password, account?.passwordHash);
    const token = randomBytes(32).toString("base64url");
    if (!valid || !account || !await this.repository.signIn(account, sessionHash(token))) {
      await this.limits.failedSignIn(request);
      throw new UnauthorizedException();
    }
    return token;
  }
}
