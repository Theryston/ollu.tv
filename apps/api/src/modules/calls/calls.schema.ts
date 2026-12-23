import { sql } from "drizzle-orm";
import { bigint, check, jsonb, pgTable, text, timestamp, uniqueIndex, uuid } from "drizzle-orm/pg-core";
import { conversations } from "../conversations/conversations.schema.js";
import { recordColumns } from "../database/record-columns.js";
import type { CallRuntime } from "./call-runtime.js";

const statuses = ["preparing", "active", "finalizing", "complete", "incomplete", "failed"] as const;

// One private object per attempt. The recording ID doubles as the opaque room name.
export const callRecordings = pgTable("call_recordings", {
  ...recordColumns(),
  conversationId: uuid("conversation_id").notNull().references(() => conversations.id),
  status: text("status", { enum: statuses }).notNull().default("preparing"),
  objectKey: text("object_key").notNull().unique(),
  roomSid: text("room_sid").unique(),
  egressId: text("egress_id").unique(),
  elapsedMs: bigint("elapsed_ms", { mode: "number" }).notNull().default(0),
  retryUntil: timestamp("retry_until", { withTimezone: true }),
  runtime: jsonb("runtime").$type<CallRuntime>(),
  leaseUntil: timestamp("lease_until", { withTimezone: true }),
  retiredAt: timestamp("retired_at", { withTimezone: true }),
}, (table) => [
  check("recording_status", sql`${table.status} in ('preparing', 'active', 'finalizing', 'complete', 'incomplete', 'failed')`),
  uniqueIndex("current_call").on(table.conversationId).where(sql`${table.retiredAt} is null`),
]);
