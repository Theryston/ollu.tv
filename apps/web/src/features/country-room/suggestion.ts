"use client";

import { countryRoomSuggestionSchema } from "@ollu/contracts";
import { queryOptions, useQuery } from "@tanstack/react-query";
import { requestJson } from "../../lib/api.ts";

export const countryRoomSuggestion = queryOptions({
  queryKey: ["country-room", "suggestion"],
  queryFn: ({ signal }) =>
    requestJson("/country-room/suggestion", countryRoomSuggestionSchema, { signal }),
  select: ({ countryRoom }) => countryRoom,
  staleTime: Infinity,
});

export function useCountryRoomSuggestion(enabled: boolean) {
  return useQuery({ ...countryRoomSuggestion, enabled });
}
