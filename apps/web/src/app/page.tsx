"use client";

import { ThemeControl } from "@/components/theme-control";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import {
  DEFAULT_COUNTRY_ROOM,
  type CountryRoom,
  useCountryRoomSuggestion,
} from "@/lib/country-room";

const countryRoomNames: Record<CountryRoom, string> = {
  BR: "Brazil",
  US: "United States",
};

export default function Home() {
  const suggestion = useCountryRoomSuggestion();
  const countryRoom = suggestion.data ?? DEFAULT_COUNTRY_ROOM;

  return (
    <main className="grid min-h-svh place-items-center px-4 py-8">
      <Card className="w-full max-w-sm">
        <CardHeader className="flex flex-wrap items-center justify-between gap-3">
          <h1 className="text-2xl font-semibold tracking-tight">Ollu.tv</h1>
          <ThemeControl />
        </CardHeader>
        <CardContent>
          <dl>
            <dt className="text-sm text-muted-foreground">Country Room</dt>
            <dd className="mt-1 text-base font-medium">{countryRoomNames[countryRoom]}</dd>
          </dl>
        </CardContent>
      </Card>
    </main>
  );
}
