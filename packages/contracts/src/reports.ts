import { z } from "zod";
import { modeSchema } from "./presence.ts";
import { originCitySchema, originCountrySchema } from "./origin.ts";

export const reportLocationSchema = z.strictObject({
  country: originCountrySchema,
  city: originCitySchema.optional(),
});
export type ReportLocation = z.infer<typeof reportLocationSchema>;

export const reportConversationsSchema = z.array(z.strictObject({
  conversationId: z.uuidv7(),
  partner: reportLocationSchema.nullable(),
  mode: modeSchema,
  startedAt: z.int().positive(),
  endedAt: z.int().positive().nullable(),
}));
export type ReportConversation = z.infer<typeof reportConversationsSchema>[number];

export const reportReasonSchema = z.enum([
  "sexual", "underage", "harassment", "violence", "spam", "privacy", "other",
]);
export type ReportReason = z.infer<typeof reportReasonSchema>;

export const submitReportSchema = z.strictObject({
  conversationId: z.uuidv7(),
  reason: reportReasonSchema,
  comment: z.string().max(2_000).trim().refine((value) => !value.includes("\0")).optional(),
});
export type SubmitReport = z.infer<typeof submitReportSchema>;
export const reportReceiptSchema = z.strictObject({ status: z.literal("saved") });

export const reportReviewSchema = z.strictObject({ decision: z.enum(["confirmed", "excluded"]) });
export type ReportReview = z.infer<typeof reportReviewSchema>;
export const reviewResultSchema = z.strictObject({ banned: z.boolean() });

export const reportQueueSchema = z.array(z.strictObject({
  id: z.uuidv7(),
  conversationId: z.uuidv7(),
  reporterId: z.uuidv7(),
  reportedId: z.uuidv7(),
  reason: reportReasonSchema,
  comment: z.string().max(2_000).nullable(),
  submittedAt: z.int().positive(),
  eligibility: z.enum(["eligible", "review", "confirmed", "excluded", "closed"]).optional(),
  possibleRepeatAbuse: z.boolean(),
  possibleReporterOverlap: z.boolean(),
}));
export type QueuedReport = z.infer<typeof reportQueueSchema>[number];
