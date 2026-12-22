import { useQuery } from "@tanstack/react-query";

export const COUNTRY_ROOMS = ["BR", "US"] as const;
export type CountryRoom = (typeof COUNTRY_ROOMS)[number];
export const DEFAULT_COUNTRY_ROOM: CountryRoom = "BR";

export function isCountryRoom(value: unknown): value is CountryRoom {
  return COUNTRY_ROOMS.some((room) => room === value);
}

const apiUrl = process.env.NEXT_PUBLIC_API_URL ?? "http://127.0.0.1:3001";
const suggestionUrl = `${apiUrl.replace(/\/+$/, "")}/country-room/suggestion`;

export function useCountryRoomSuggestion(enabled: boolean) {
  return useQuery({
    enabled,
    queryKey: ["country-room", "suggestion"],
    queryFn: async ({ signal }) => {
      const response = await fetch(suggestionUrl, { signal, cache: "no-store" });
      if (!response.ok) {
        throw new Error("The Country Room suggestion request failed.");
      }

      const { countryRoom } = await response.json();
      if (!isCountryRoom(countryRoom)) {
        throw new Error("The API returned an unsupported Country Room.");
      }
      return countryRoom;
    },
    retry: false,
    staleTime: Infinity,
  });
}
