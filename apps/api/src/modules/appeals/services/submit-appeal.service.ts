import { ConflictException, ForbiddenException, Injectable } from "@nestjs/common";
import type { SubmitAppeal } from "@ollu/contracts";
import { parseCookie } from "cookie";
import type { IncomingHttpHeaders } from "node:http";
import { AppConfig } from "../../../config/config.module.js";
import { guestCookie, tokenHash } from "../../guests/services/resolve-guest.service.js";
import { AppealsRepository } from "../appeals.repository.js";

@Injectable()
export class SubmitAppealService {
  constructor(private readonly config: AppConfig, private readonly appeals: AppealsRepository) {}

  async execute({ cookie, origin }: IncomingHttpHeaders, input: SubmitAppeal) {
    const token = parseCookie(cookie ?? "")[guestCookie];
    if (!token || (origin !== undefined && !this.config.webOrigins.includes(origin))) throw new ForbiddenException();
    if (!await this.appeals.submit(tokenHash(token), input)) throw new ConflictException();
    return { submitted: true } as const;
  }
}
