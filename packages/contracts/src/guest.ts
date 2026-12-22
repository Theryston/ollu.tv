import { z } from "zod";

export const guestSessionSchema = z.strictObject({ status: z.literal("ready") });
export type GuestSession = z.infer<typeof guestSessionSchema>;
