import { z } from "zod";

export const countryRoomSchema = z.enum(["BR", "US"]);
export type CountryRoom = z.infer<typeof countryRoomSchema>;

export const countryRoomSuggestionSchema = z.object({
  countryRoom: countryRoomSchema,
});
export type CountryRoomSuggestion = z.infer<typeof countryRoomSuggestionSchema>;
