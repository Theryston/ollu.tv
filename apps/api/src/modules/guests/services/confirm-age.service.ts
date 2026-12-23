import { ForbiddenException, Injectable } from "@nestjs/common";
import type { IncomingHttpHeaders } from "node:http";
import { UsersRepository } from "../../users/users.repository.js";
import { ResolveGuestService } from "./resolve-guest.service.js";

@Injectable()
export class ConfirmAgeService {
  constructor(
    private readonly resolveGuest: ResolveGuestService,
    private readonly users: UsersRepository,
  ) {}

  async execute(headers: IncomingHttpHeaders) {
    const guest = await this.resolveGuest.execute(headers, "session");
    if (!guest) throw new ForbiddenException();
    if (!guest.ageConfirmed && !await this.users.confirmGuestAge(guest.id)) {
      // Access can change between the session check and the guarded update.
      await this.resolveGuest.execute(headers, "session");
      throw new ForbiddenException();
    }
  }
}
