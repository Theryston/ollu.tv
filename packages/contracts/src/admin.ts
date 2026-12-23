import { z } from "zod";

export const adminLoginSchema = z.strictObject({
  email: z.string().trim().toLowerCase().max(254).pipe(z.email()),
  password: z.string().min(1).max(1024),
});
export type AdminLogin = z.infer<typeof adminLoginSchema>;

export const adminSessionSchema = z.strictObject({ authenticated: z.boolean() });
export type AdminSession = z.infer<typeof adminSessionSchema>;
