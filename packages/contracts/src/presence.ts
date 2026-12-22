import { z } from "zod";
import { countryRoomSchema } from "./country-room.ts";
import { originCitySchema, originCountrySchema, originRegionSchema, visitorOriginSchema } from "./origin.ts";

export const modeSchema = z.enum(["text", "voice", "video"]);
export type Mode = z.infer<typeof modeSchema>;

export const presenceGroupSchema = z.strictObject({
  countryRoom: countryRoomSchema,
  mode: modeSchema,
});
export type PresenceGroup = z.infer<typeof presenceGroupSchema>;

// The discovery feed contains a sorted set of codes, without counts or locations.
export const availableCountriesSchema = z.array(countryRoomSchema)
  .max(countryRoomSchema.options.length)
  .refine((codes) => codes.every((code, index) => index === 0 || codes[index - 1]! < code));

export const presenceTabSchema = z.strictObject({ tab: z.string().min(1).max(128) });
export type PresenceTab = z.infer<typeof presenceTabSchema>;
export const presenceTabCheckSchema = z.strictObject({ current: z.boolean() });
export type PresenceTabCheck = z.infer<typeof presenceTabCheckSchema>;

export const presenceRevisionSchema = z.int().positive();
export const presenceResumeSchema = presenceGroupSchema.extend({
  ifRevision: presenceRevisionSchema.optional(),
});
export type PresenceResume = z.infer<typeof presenceResumeSchema>;

export const presenceCityLimit = 192;

// Public city markers always use coarse coordinates.
export const presenceCitySchema = z.strictObject({
  country: originCountrySchema,
  city: originCitySchema,
  region: originRegionSchema.optional(),
  latitude: z.number().min(-90).max(90).multipleOf(0.1),
  longitude: z.number().min(-180).max(180).multipleOf(0.1),
  count: z.int().positive(),
});
export type PresenceCity = z.infer<typeof presenceCitySchema>;

export function presenceCityKey({ country, city, region }: Pick<PresenceCity, "country" | "city" | "region">) {
  return `${country}:${city.normalize("NFC").trim().replace(/\s+/gu, " ").toLowerCase()}:${region ?? ""}`;
}

// Only the existing shared markers are retained while a Match is active.
// Neither endpoint contains the underlying per-connection estimate or a count.
const cityMarkerSchema = presenceCitySchema.omit({ count: true });
export const routeMarkersSchema = z.strictObject({
  origin: z.union([cityMarkerSchema, z.strictObject({ country: originCountrySchema })]),
  destination: cityMarkerSchema.optional(),
});
export type RouteMarkers = z.infer<typeof routeMarkersSchema>;

export const presenceViewSchema = z.strictObject({
  group: presenceGroupSchema,
  revision: presenceRevisionSchema,
  online: z.int().positive(),
  countries: z.record(originCountrySchema, z.int().positive()),
  cities: z.array(presenceCitySchema).max(presenceCityLimit),
  origin: visitorOriginSchema,
  route: routeMarkersSchema.optional(),
});
export type PresenceView = z.infer<typeof presenceViewSchema>;

export const presenceErrorSchema = z.strictObject({
  reason: z.enum(["invalid-selection", "forbidden", "unavailable"]),
});
export type PresenceError = z.infer<typeof presenceErrorSchema>;
