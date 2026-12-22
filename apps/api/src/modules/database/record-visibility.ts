import { isNotNull, isNull } from "drizzle-orm";
import type { PgColumn } from "drizzle-orm/pg-core";

export type RecordVisibility = "active" | "deleted" | "all";

export function visibleRecords(
  table: { deletedAt: PgColumn },
  visibility: RecordVisibility = "active",
) {
  if (visibility === "all") return undefined;
  if (visibility === "deleted") return isNotNull(table.deletedAt);
  return isNull(table.deletedAt);
}
