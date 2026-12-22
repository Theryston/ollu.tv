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
import { INTERFACE_LANGUAGES, type InterfaceLanguage } from "@/lib/interface-language";
import { useInterfaceLanguage } from "@/lib/interface-language-provider";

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

function PreferenceRadioGroup<Choice extends string>({
  name,
  legend,
  options,
  labels,
  selection,
  onSelect,
}: {
  name: string;
  legend: string;
  options: readonly Choice[];
  labels: Record<Choice, string>;
  selection: Choice;
  onSelect: (choice: Choice) => void;
}) {
  return (
    <fieldset>
      <legend className="mb-1.5 text-sm font-medium">{legend}</legend>
      <div className="grid gap-1.5">
        {options.map((option) => {
          const checked = selection === option;

          return (
            <label
              key={option}
              className="flex min-h-11 cursor-pointer items-center gap-2 rounded-md border bg-background px-3 has-checked:border-ring"
            >
              <input
                className="size-4 accent-foreground"
                type="radio"
                name={name}
                value={option}
                checked={checked}
                onChange={() => onSelect(option)}
                onClick={() => {
                  // A checked option can be confirmed without a change event.
                  if (checked) onSelect(option);
                }}
                onKeyDown={(event) => {
                  if (checked && event.key === " ") {
                    event.preventDefault();
                    onSelect(option);
                  }
                }}
              />
              {labels[option]}
            </label>
          );
        })}
      </div>
    </fieldset>
  );
}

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
            <PreferenceRadioGroup
              name="interface-language"
              legend={messages.interfaceLanguage}
              options={INTERFACE_LANGUAGES}
              labels={messages.languageNames}
              selection={language}
              onSelect={setLanguage}
            />
            <PreferenceRadioGroup
              name="country-room"
              legend={messages.countryRoom}
              options={COUNTRY_ROOMS}
              labels={messages.roomNames}
              selection={countryRoom}
              onSelect={setCountryRoom}
            />
          </div>
          <CountryLookupAttribution language={language} />
        </CardContent>
      </Card>
    </main>
  );
}
