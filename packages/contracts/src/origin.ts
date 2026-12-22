import { z } from "zod";

export const originCountrySchema = z.string().regex(/^[A-Z]{2}$/);
export const originCitySchema = z.string().trim().min(1).max(100).regex(/^[\p{L}\p{M}\p{N} .’'()-]+$/u);
export const originRegionSchema = z.string().regex(/^[A-Z0-9]{1,3}$/);

export const visitorOriginSchema = z.discriminatedUnion("precision", [
  z.strictObject({ precision: z.literal("unknown") }),
  z.strictObject({ precision: z.literal("country"), country: originCountrySchema }),
  z.strictObject({
    precision: z.literal("city"),
    simulated: z.literal(true).optional(),
    country: originCountrySchema,
    city: originCitySchema,
    region: originRegionSchema.optional(),
    latitude: z.number().min(-90).max(90),
    longitude: z.number().min(-180).max(180),
  }),
]);
export type VisitorOrigin = z.infer<typeof visitorOriginSchema>;
