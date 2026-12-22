import { ForbiddenException, Injectable } from "@nestjs/common";
import { presenceGroupSchema, presenceResumeSchema } from "@ollu/contracts";
import { CheckGuestAccessService } from "../../guests/services/check-guest-access.service.js";
import { type PresenceConnection, PresenceRepository } from "../presence.repository.js";

@Injectable()
export class SelectGroupService {
  constructor(
    private readonly presence: PresenceRepository,
    private readonly checkAccess: CheckGuestAccessService,
  ) {}

  async execute(
    connection: PresenceConnection, operation: "select" | "resume", selection: unknown,
  ) {
    const schema = operation === "select" ? presenceGroupSchema : presenceResumeSchema;
    const parsed = schema.safeParse(selection);
    if (!parsed.success) return null;
    if (!await this.checkAccess.execute(connection.guestId)) throw new ForbiddenException();
    return this.presence.select(connection, operation, parsed.data);
  }
}
