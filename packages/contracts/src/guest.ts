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
  banId: z.uuidv7().optional(),
  appealed: z.literal(true).optional(),
  until: z.int().positive().max(8_640_000_000_000_000).nullable(),
});
export type GuestBan = z.infer<typeof guestBanSchema>;

export const submitAppealSchema = guestBanSchema.pick({ until: true, banId: true }).extend({
  note: z.string().trim().max(600).refine(value => !value.includes("\0")),
});
export type SubmitAppeal = z.infer<typeof submitAppealSchema>;
export const appealReceiptSchema = z.strictObject({ submitted: z.literal(true) });
export const appealQueueSchema = z.array(z.strictObject({
  guestId: z.uuidv7(), submittedAt: z.int().positive(), note: z.string(), until: guestBanSchema.shape.until,
}));
