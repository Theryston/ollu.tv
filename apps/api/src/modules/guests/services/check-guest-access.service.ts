import { Injectable } from "@nestjs/common";
import { setImmediate } from "node:timers/promises";
import { UsersRepository } from "../../users/users.repository.js";

@Injectable()
export class CheckGuestAccessService {
  private batch?: { ids: Set<string>; allowed: Promise<Set<string>> };

  constructor(private readonly users: UsersRepository) {}

  async execute(id: string) {
    // Coalesce concurrent selections and lease renewals, including duplicate tabs.
    if (!this.batch) {
      const ids = new Set<string>();
      const allowed = setImmediate().then(() => {
        this.batch = undefined;
        return this.users.accessibleGuestIds([...ids]);
      });
      this.batch = { ids, allowed };
    }
    this.batch.ids.add(id);
    return (await this.batch.allowed).has(id);
  }
}
