import { z } from "zod";
import { countryRoomSchema } from "./country-room.ts";
import { originCountrySchema, visitorOriginSchema } from "./origin.ts";

export const modeSchema = z.enum(["text", "voice", "video"]);
export type Mode = z.infer<typeof modeSchema>;

export const presenceGroupSchema = z.strictObject({
  countryRoom: countryRoomSchema,
  mode: modeSchema,
});
export type PresenceGroup = z.infer<typeof presenceGroupSchema>;

export const presenceRevisionSchema = z.int().positive();
export const presenceResumeSchema = presenceGroupSchema.extend({
  ifRevision: presenceRevisionSchema.optional(),
});
export type PresenceResume = z.infer<typeof presenceResumeSchema>;

export const presenceViewSchema = z.strictObject({
  group: presenceGroupSchema,
  revision: presenceRevisionSchema,
  online: z.int().positive(),
  countries: z.record(originCountrySchema, z.int().positive()),
  origin: visitorOriginSchema,
});
export type PresenceView = z.infer<typeof presenceViewSchema>;

export const presenceErrorSchema = z.strictObject({
  reason: z.enum(["invalid-selection", "forbidden", "unavailable"]),
});
export type PresenceError = z.infer<typeof presenceErrorSchema>;
