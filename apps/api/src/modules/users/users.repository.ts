import { activeBan, banId, restriction, until } from "../appeals/active-ban.js";
import { appeals } from "../appeals/appeals.schema.js";
import { Injectable } from "@nestjs/common";
import { InjectDrizzle } from "@nestjs/drizzle";
import { and, eq, inArray, isNotNull, isNull, lte, or, sql } from "drizzle-orm";
import type { Database } from "../database/database.module.js";
import { visibleRecords, type RecordVisibility } from "../database/record-visibility.js";
import { users } from "./users.schema.js";

const guestAccess = and(
  visibleRecords(users),
  eq(users.isGuest, true),
  isNotNull(users.guestTokenHash),
  or(isNull(users.bannedUntil), lte(users.bannedUntil, sql`statement_timestamp()`)),
);

@Injectable()
export class UsersRepository {
  constructor(@InjectDrizzle() private readonly db: Database) {}

  async create({ isGuest, guestTokenHash }: Pick<typeof users.$inferInsert, "isGuest" | "guestTokenHash">) {
    const [user] = await this.db.insert(users).values({ isGuest, guestTokenHash }).returning();
    if (!user) throw new Error("User insert returned no row.");
    return user;
  }

  async accessibleGuest(guestTokenHash: string) {
    const [guest] = await this.db.select({
      id: users.id,
      ageConfirmed: sql<boolean>`${users.ageConfirmedAt} is not null`,
    }).from(users).where(and(
      guestAccess,
      eq(users.guestTokenHash, guestTokenHash),
    ));
    return guest;
  }

  // Restore the same row even during a Ban. Access is checked separately before entry.
  async rotateGuestToken(previous: string, next: string) {
    const [guest] = await this.db.update(users).set({ guestTokenHash: next }).where(and(
      visibleRecords(users), eq(users.isGuest, true), eq(users.guestTokenHash, previous),
    )).returning({ id: users.id });
    return guest;
  }

  async activeGuestBan(guestTokenHash: string) {
    const [ban] = await this.db.select({
      until, banId,
      appealed: sql<boolean>`exists(select 1 from ${appeals} where ${appeals.guestId} = ${users}.id
        and ${visibleRecords(appeals)} and ${appeals.restriction} = ${restriction})`,
    }).from(users).where(and(activeBan, eq(users.guestTokenHash, guestTokenHash)));
    return ban;
  }

  async confirmGuestAge(id: string) {
    const [guest] = await this.db.update(users)
      .set({ ageConfirmedAt: sql`coalesce(${users.ageConfirmedAt}, statement_timestamp())` })
      .where(and(guestAccess, eq(users.id, id)))
      .returning({ id: users.id });
    return !!guest;
  }

  async accessibleGuestIds(ids: string[], confirmedOnly = false) {
    const allowed = new Set<string>();
    for (let start = 0; start < ids.length; start += 1_000) {
      const rows = await this.db.select({ id: users.id }).from(users).where(and(
        guestAccess, confirmedOnly ? isNotNull(users.ageConfirmedAt) : undefined,
        inArray(users.id, ids.slice(start, start + 1_000)),
      ));
      for (const { id } of rows) allowed.add(id);
    }
    return allowed;
  }

  findById(id: string, visibility: RecordVisibility = "active") {
    return this.db.query.users.findFirst({
      where: and(eq(users.id, id), visibleRecords(users, visibility)),
    });
  }

  async delete(id: string) {
    const [user] = await this.db.update(users)
      .set({ deletedAt: sql`statement_timestamp()` })
      .where(and(eq(users.id, id), visibleRecords(users)))
      .returning();
    return user;
  }

  async restore(id: string) {
    const [user] = await this.db.update(users)
      .set({ deletedAt: null })
      .where(and(eq(users.id, id), visibleRecords(users, "deleted")))
      .returning();
    return user;
  }

  async hardDelete(id: string) {
    const [removed] = await this.db.delete(users)
      .where(eq(users.id, id))
      .returning({ id: users.id });
    return removed;
  }
}
