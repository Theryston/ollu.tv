import { Injectable, UnauthorizedException } from "@nestjs/common";
import { jwtVerify, SignJWT } from "jose";
import { createHash, randomBytes } from "node:crypto";
import { AppConfig } from "../../config/config.module.js";

export const accessSeconds = 300;
export const adminCookie = "ollu.admin";
export const refreshCookie = "ollu.refresh";
const issuer = "ollu-api";
const audience = "ollu-admin";

export function sessionHash(token: string) {
  return createHash("sha256").update(token).digest("hex");
}

@Injectable()
export class AdminTokens {
  constructor(private readonly config: AppConfig) {}

  refreshToken() {
    return randomBytes(32).toString("base64url");
  }

  async issue(accountId: string, refresh: string) {
    // Binding the JWT to the current digest invalidates it on every rotation.
    const access = await new SignJWT({})
      .setProtectedHeader({ alg: "HS256", typ: "JWT" })
      .setIssuer(issuer).setAudience(audience)
      .setSubject(accountId).setJti(sessionHash(refresh))
      .setIssuedAt().setExpirationTime(`${accessSeconds}s`)
      .sign(this.config.adminSigningKey);
    return { access, refresh };
  }

  async verify(access: string) {
    const verified = await jwtVerify(access, this.config.adminSigningKey, {
      algorithms: ["HS256"], typ: "JWT", issuer, audience, maxTokenAge: accessSeconds,
      requiredClaims: ["exp", "sub", "jti"],
    }).catch(() => undefined);
    const { sub, jti } = verified?.payload ?? {};
    if (!sub || !jti) throw new UnauthorizedException();
    return { accountId: sub, tokenHash: jti };
  }
}
