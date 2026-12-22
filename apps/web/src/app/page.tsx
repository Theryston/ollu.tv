"use client";

import { CountryLookupAttribution } from "@/components/country-lookup-attribution";
import { ThemeControl } from "@/components/theme-control";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { useBrowserPreference } from "@/lib/browser-preference";
import {
  COUNTRY_ROOMS,
  DEFAULT_COUNTRY_ROOM,
  isCountryRoom,
  useCountryRoomSuggestion,
  type CountryRoom,
} from "@/lib/country-room";
import {
  INTERFACE_LANGUAGES,
  isInterfaceLanguage,
  useInterfaceLanguage,
  type InterfaceLanguage,
} from "@/lib/interface-language";

const entryMessages = {
  en: {
    interfaceLanguage: "Interface Language",
    countryRoom: "Country Room",
    languageNames: { en: "English", "pt-BR": "Brazilian Portuguese" },
    roomNames: { BR: "Brazil", US: "United States" },
  },
  "pt-BR": {
    interfaceLanguage: "Idioma da interface",
    countryRoom: "Sala por país",
    languageNames: { en: "Inglês", "pt-BR": "Português do Brasil" },
    roomNames: { BR: "Brasil", US: "Estados Unidos" },
  },
} satisfies Record<
  InterfaceLanguage,
  {
    interfaceLanguage: string;
    countryRoom: string;
    languageNames: Record<InterfaceLanguage, string>;
    roomNames: Record<CountryRoom, string>;
  }
>;

const selectClassName =
  "min-h-11 w-full rounded-md border bg-background px-3 text-base text-foreground";

export default function Home() {
  const { language, setLanguage } = useInterfaceLanguage();
  const messages = entryMessages[language];
  const [manualRoom, setCountryRoom] = useBrowserPreference("ollu.country-room", isCountryRoom);
  const suggestion = useCountryRoomSuggestion(manualRoom === null);
  const countryRoom = manualRoom ?? suggestion.data ?? DEFAULT_COUNTRY_ROOM;

  return (
    <main className="grid min-h-svh place-items-center px-4 py-8">
      <Card className="w-full max-w-sm">
        <CardHeader className="flex flex-wrap items-center justify-between gap-3">
          <h1 className="text-2xl font-semibold tracking-tight">Ollu.tv</h1>
          <ThemeControl language={language} />
        </CardHeader>
        <CardContent>
          <div className="grid gap-4">
            <div className="grid gap-1.5">
              <label className="text-sm font-medium" htmlFor="interface-language">
                {messages.interfaceLanguage}
              </label>
              <select
                id="interface-language"
                className={selectClassName}
                value={language}
                onChange={(event) => {
                  const value = event.target.value;
                  if (isInterfaceLanguage(value)) setLanguage(value);
                }}
              >
                {INTERFACE_LANGUAGES.map((language) => (
                  <option key={language} value={language}>
                    {messages.languageNames[language]}
                  </option>
                ))}
              </select>
            </div>
            <div className="grid gap-1.5">
              <label className="text-sm font-medium" htmlFor="country-room">
                {messages.countryRoom}
              </label>
              <select
                id="country-room"
                className={selectClassName}
                value={countryRoom}
                onChange={(event) => {
                  const value = event.target.value;
                  if (isCountryRoom(value)) setCountryRoom(value);
                }}
              >
                {COUNTRY_ROOMS.map((room) => (
                  <option key={room} value={room}>
                    {messages.roomNames[room]}
                  </option>
                ))}
              </select>
            </div>
          </div>
          <CountryLookupAttribution language={language} />
        </CardContent>
      </Card>
    </main>
  );
}
