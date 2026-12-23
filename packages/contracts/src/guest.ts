import { z } from "zod";

export const guestSessionSchema = z.strictObject({
  status: z.literal("ready"),
  ageConfirmed: z.boolean(),
});
export type GuestSession = z.infer<typeof guestSessionSchema>;

export const ageConfirmationSchema = z.strictObject({ ageConfirmed: z.literal(true) });
export type AgeConfirmation = z.infer<typeof ageConfirmationSchema>;
export const confirmedGuestSessionSchema = guestSessionSchema.extend(ageConfirmationSchema.shape);
export type ConfirmedGuestSession = z.infer<typeof confirmedGuestSessionSchema>;

export const guestBanSchema = z.strictObject({
  reason: z.literal("banned"),
  until: z.int().positive().max(8_640_000_000_000_000).nullable(),
});
export type GuestBan = z.infer<typeof guestBanSchema>;
