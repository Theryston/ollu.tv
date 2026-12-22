import { Injectable } from "@nestjs/common";
import { InjectDrizzle } from "@nestjs/drizzle";
import { and, eq, sql } from "drizzle-orm";
import type { Database } from "../database/database.module.js";
import { visibleRecords, type RecordVisibility } from "../database/record-visibility.js";
import { users } from "./users.schema.js";

@Injectable()
export class UsersRepository {
  constructor(@InjectDrizzle() private readonly db: Database) {}

  async create({ isGuest }: Pick<typeof users.$inferInsert, "isGuest">) {
    const [user] = await this.db.insert(users).values({ isGuest }).returning();
    if (!user) throw new Error("User insert returned no row.");
    return user;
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
