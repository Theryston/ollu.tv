import { z } from "zod";

export const rateLimitSchema = z.strictObject({
  reason: z.literal("rate-limited"),
  retryAfterSeconds: z.int().positive(),
});
export type RateLimit = z.infer<typeof rateLimitSchema>;
