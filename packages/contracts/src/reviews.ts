import { countryRoomSchema } from "./country-room.ts";
import { z } from "zod";
import { modeSchema } from "./presence.ts";
import { reportLocationSchema, reportQueueSchema } from "./reports.ts";
import { photoTypes, videoTypes } from "./chat.ts";

const timestamp = z.int().positive();
const count = z.int().nonnegative();
export const visitorActivitySchema = z.strictObject({
  mode: z.enum(["calls", "voice", "video", "text"]).optional(),
  minutes: z.string().regex(/^\d{1,6}$/).optional(),
  city: z.string().trim().min(1).max(100).refine(s => !s.includes("\0")).optional(),
  country: countryRoomSchema.optional(),
  media: z.enum(["any", "once", "photo", "video"]).optional(),
  reports: z.enum(["sent", "received"]).optional(),
  age: z.enum(["confirmed", "unconfirmed"]).optional(),
});
export const adminVisitorQuerySchema = z.strictObject({
  ...visitorActivitySchema.shape,
  page: z.string().regex(/^[1-9]\d{0,6}$/).transform(Number).default(1),
  search: z.string().trim().max(36).regex(/^[a-f\d-]*$/i).default(""),
  status: z.enum(["all", "active", "banned"]).default("all"),
}).refine(value => value.mode !== "text" || !value.minutes);
export type AdminVisitorQuery = z.infer<typeof adminVisitorQuerySchema>;
export const adminIdSchema = z.strictObject({ id: z.uuidv7() });
export const adminMediaSchema = adminIdSchema.extend({ mediaId: z.uuidv7() });
export const adminVisitorSchema = z.strictObject({
  id: z.uuidv7(), createdAt: timestamp, ageConfirmedAt: timestamp.nullable(),
  bannedUntil: timestamp.nullable(), banned: z.boolean(),
  conversations: count, reportsReceived: count, reportsSent: count,
});
export type AdminVisitor = z.infer<typeof adminVisitorSchema>;
export const adminVisitorsSchema = z.strictObject({
  page: z.int().positive(), pageSize: z.int().positive(), total: count,
  stats: z.strictObject({ visitors: count, banned: count, reports: count, conversations: count }),
  visitors: z.array(adminVisitorSchema),
});
export type AdminVisitors = z.infer<typeof adminVisitorsSchema>;
export const adminConversationSchema = z.strictObject({
  id: z.uuidv7(), firstGuestId: z.uuidv7(), secondGuestId: z.uuidv7(),
  firstLocation: reportLocationSchema.nullable(), secondLocation: reportLocationSchema.nullable(),
  mode: modeSchema, startedAt: timestamp, endedAt: timestamp.nullable(),
});
export type AdminConversation = z.infer<typeof adminConversationSchema>;
export const adminVisitorDetailSchema = adminVisitorSchema.extend({
  reports: z.array(reportQueueSchema.element.omit({ possibleRepeatAbuse: true, possibleReporterOverlap: true })),
  history: z.array(adminConversationSchema),
});
export type AdminVisitorDetail = z.infer<typeof adminVisitorDetailSchema>;
export const adminHistorySchema = adminConversationSchema.extend({
  messages: z.array(z.strictObject({
    id: z.uuidv7(), senderId: z.uuidv7(), text: z.string(), createdAt: timestamp,
    attachment: z.strictObject({
      type: z.enum([...photoTypes, ...videoTypes]), bytes: z.int().positive(), viewOnce: z.boolean(), opened: z.boolean(),
    }).nullable(),
  })),
  recordings: z.array(z.strictObject({
    id: z.uuidv7(), available: z.boolean(),
    status: z.enum(["preparing", "active", "collecting", "finalizing", "complete", "incomplete", "failed"]),
  })),
  reviews: z.array(z.strictObject({
    accountId: z.uuidv7(), createdAt: timestamp, kind: z.enum(["history", "attachment", "recording"]),
  })),
});
export type AdminHistory = z.infer<typeof adminHistorySchema>;

export const banDecisionSchema = z.strictObject({
  action: z.enum(["ban", "lift", "reverse"]),
  reason: z.string().trim().min(1).max(500).refine(value => !value.includes("\0")),
  until: timestamp.max(253402300799999).nullable(),
  previous: z.uuidv7().nullable(),
});
export type BanDecision = z.infer<typeof banDecisionSchema>;
export const adminBansSchema = z.strictObject({
  id: z.uuidv7(), banned: z.boolean(), bannedUntil: timestamp.nullable(),
  banEvents: z.array(banDecisionSchema.omit({ previous: true }).extend({
    id: z.uuidv7(), accountId: z.uuidv7().nullable(), createdAt: timestamp,
    automaticLevel: z.int().min(1).max(3).nullable(),
    reportIds: z.array(z.uuidv7()).length(3).nullable(),
  })),
});
export type AdminBans = z.infer<typeof adminBansSchema>;
