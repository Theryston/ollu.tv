import { Injectable } from "@nestjs/common";
import { InjectDrizzle } from "@nestjs/drizzle";
import type { SubmitAppeal } from "@ollu/contracts";
import { and, asc, eq, sql } from "drizzle-orm";
import type { Database } from "../database/database.module.js";
import { visibleRecords, type RecordVisibility } from "../database/record-visibility.js";
import { users } from "../users/users.schema.js";
import { activeBan, banId, restriction, until } from "./active-ban.js";
import { appeals } from "./appeals.schema.js";

@Injectable()
export class AppealsRepository {
  constructor(@InjectDrizzle() private readonly db: Database) {}

  async submit(hash: string, input: SubmitAppeal) {
    return this.db.transaction(async tx => {
      // Take the same Guest lock as administrative decisions before reading the latest event.
      const [guest] = await tx.select({ id: users.id }).from(users)
        .where(and(activeBan, eq(users.guestTokenHash, hash))).for("update");
      if (!guest) return false;
      const [ban] = await tx.select({ banId, until, restriction }).from(users)
        .where(and(activeBan, eq(users.id, guest.id)));
      if (!ban || (ban.banId ?? undefined) !== input.banId || (ban.until?.getTime() ?? null) !== input.until) return false;
      await tx.insert(appeals).values({ guestId: guest.id, restriction: ban.restriction, note: input.note })
        .onConflictDoNothing();
      return true;
    });
  }

  async pending() {
    const rows = await this.db.select({
      guestId: appeals.guestId, note: appeals.note, submittedAt: appeals.createdAt, until,
    }).from(appeals).innerJoin(users, eq(users.id, appeals.guestId))
      .where(and(visibleRecords(appeals), activeBan, eq(appeals.restriction, restriction)))
      .orderBy(asc(appeals.createdAt), asc(appeals.id));
    return rows.map(row => ({ ...row, submittedAt: row.submittedAt.getTime(), until: row.until?.getTime() ?? null }));
  }

  findById(id: string, visibility: RecordVisibility = "active") {
    return this.db.query.appeals.findFirst({ where: and(eq(appeals.id, id), visibleRecords(appeals, visibility)) });
  }

  async delete(id: string) {
    const [row] = await this.db.update(appeals).set({ deletedAt: sql`statement_timestamp()` })
      .where(and(eq(appeals.id, id), visibleRecords(appeals))).returning();
    return row;
  }

  async restore(id: string) {
    const [row] = await this.db.update(appeals).set({ deletedAt: null })
      .where(and(eq(appeals.id, id), visibleRecords(appeals, "deleted"))).returning();
    return row;
  }
}
