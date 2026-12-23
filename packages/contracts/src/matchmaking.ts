import { rateLimitSchema } from "./rate-limit.ts";
import { z } from "zod";
import { originCitySchema, originCountrySchema, originRegionSchema } from "./origin.ts";
import { presenceGroupSchema } from "./presence.ts";

export const matchRecoveryMs = 15_000;

// The second match:view argument samples the Redis clock independently of device time.
export const searchElapsedSchema = z.int().nonnegative();
export type SearchElapsed = z.infer<typeof searchElapsedSchema>;

export const matchProbeReplySchema = z.literal(true);
export type MatchProbeReply = z.infer<typeof matchProbeReplySchema>;

const version = z.int().nonnegative();
const fingerprint = z.string().regex(/^[0-9a-f]{32}$/).nullish();

export const matchCommandSchema = z.discriminatedUnion("action", [
  z.strictObject({ action: z.literal("start"), fingerprint, version, group: presenceGroupSchema }),
  z.strictObject({ action: z.literal("transfer"), version }),
  z.strictObject({ action: z.literal("resume"), resumeId: z.uuid() }),
  z.strictObject({ action: z.literal("acknowledge"), attemptId: z.uuid() }),
  z.strictObject({ action: z.literal("next"), fingerprint, pairId: z.uuid() }),
  z.strictObject({ action: z.literal("leave"), pairId: z.uuid() }),
  z.strictObject({ action: z.literal("cancel"), searchId: z.uuid(), resumeId: z.uuid().optional() }),
]);
export type MatchCommand = z.infer<typeof matchCommandSchema>;

export type StartCommand = Extract<MatchCommand, { action: "start" }>;

export const searchViewSchema = z.strictObject({
  status: z.literal("searching"),
  version,
  group: presenceGroupSchema,
  startedAt: z.int().positive(),
  searchId: z.uuid(),
  controls: z.boolean(),
});
export const matchPartnerSchema = z.strictObject({
  country: originCountrySchema, city: originCitySchema.optional(), region: originRegionSchema.optional(),
  simulated: z.literal(true).optional(),
});
export type MatchPartner = z.infer<typeof matchPartnerSchema>;

const pairViewSchema = z.strictObject({
  status: z.literal("matched"), version, group: presenceGroupSchema,
  controls: z.boolean(), pairId: z.uuid(), partner: matchPartnerSchema, conversationId: z.uuidv7().optional(),
});

export const matchViewSchema = z.discriminatedUnion("status", [
  z.strictObject({ status: z.literal("idle"), version, reason: z.literal("origin-changed").optional() }),
  searchViewSchema,
  searchViewSchema.extend({ status: z.literal("suspended") }),
  searchViewSchema.extend({ status: z.literal("waiting-for-new") }),
  pairViewSchema,
  pairViewSchema.extend({ status: z.literal("reconnecting") }),
  pairViewSchema.omit({ partner: true, conversationId: true }).extend({ status: z.literal("departed") }),
  searchViewSchema.extend({ status: z.literal("connecting"), attemptId: z.uuid() }),
]).refine((view) => !("partner" in view) || (view.partner.simulated ? !view.conversationId : !!view.conversationId));
export type MatchView = z.infer<typeof matchViewSchema>;

export const matchReplySchema = z.union([
  rateLimitSchema.extend({ ok: z.literal(false) }),
  z.strictObject({ ok: z.literal(true), view: matchViewSchema, resumeId: z.uuid().optional() }),
  z.strictObject({
    ok: z.literal(false),
    reason: z.enum([
      "invalid-command", "age-required", "forbidden", "unavailable", "unknown-origin", "selection-changed",
      "stale", "not-controller",
    ]),
  }),
]);
export type MatchReply = z.infer<typeof matchReplySchema>;
