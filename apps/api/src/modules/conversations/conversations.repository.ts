import { Injectable } from "@nestjs/common";
import { InjectDrizzle } from "@nestjs/drizzle";
import { and, eq, isNull, sql } from "drizzle-orm";
import type { Database } from "../database/database.module.js";
import { visibleRecords, type RecordVisibility } from "../database/record-visibility.js";
import { conversations, type endReasons } from "./conversations.schema.js";

type Encounter = Pick<typeof conversations.$inferSelect, "id" | "firstGuestId" | "secondGuestId" | "mode" | "startedAt"> &
  Partial<Pick<typeof conversations.$inferSelect, "firstLocation" | "secondLocation">> &
  ({ endedAt?: never; endReason?: never } | { endedAt: Date; endReason: typeof endReasons[number] });

@Injectable()
export class ConversationsRepository {
  constructor(@InjectDrizzle() private readonly db: Database) {}

  // Either worker may retry a confirmation or receive the end before the start.
  async record(encounter: Encounter) {
    const insert = this.db.insert(conversations).values(encounter);
    if (!encounter.endedAt) {
      await insert.onConflictDoNothing();
      return;
    }
    await insert.onConflictDoUpdate({
      target: conversations.id,
      set: { endedAt: encounter.endedAt, endReason: encounter.endReason },
      setWhere: and(visibleRecords(conversations), isNull(conversations.endedAt)),
    });
  }

  findById(id: string, visibility: RecordVisibility = "active") {
    return this.db.query.conversations.findFirst({
      where: and(eq(conversations.id, id), visibleRecords(conversations, visibility)),
    });
  }

  async delete(id: string) {
    const [archived] = await this.db.update(conversations)
      .set({ deletedAt: sql`statement_timestamp()` })
      .where(and(eq(conversations.id, id), visibleRecords(conversations)))
      .returning();
    return archived;
  }

  async restore(id: string) {
    const [restored] = await this.db.update(conversations)
      .set({ deletedAt: null })
      .where(and(eq(conversations.id, id), visibleRecords(conversations, "deleted")))
      .returning();
    return restored;
  }
}
