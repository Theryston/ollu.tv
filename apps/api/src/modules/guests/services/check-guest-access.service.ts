import { Injectable } from "@nestjs/common";
import { setImmediate } from "node:timers/promises";
import { UsersRepository } from "../../users/users.repository.js";

@Injectable()
export class CheckGuestAccessService {
  private readonly batches = new Map<boolean, { ids: Set<string>; allowed: Promise<Set<string>> }>();

  constructor(private readonly users: UsersRepository) {}

  async execute(id: string, confirmedOnly = false) {
    // Coalesce concurrent selections and lease renewals, including duplicate tabs.
    let batch = this.batches.get(confirmedOnly);
    if (!batch) {
      const ids = new Set<string>();
      const allowed = setImmediate().then(() => {
        this.batches.delete(confirmedOnly);
        return this.users.accessibleGuestIds([...ids], confirmedOnly);
      });
      batch = { ids, allowed };
      this.batches.set(confirmedOnly, batch);
    }
    batch.ids.add(id);
    return (await batch.allowed).has(id);
  }
}
