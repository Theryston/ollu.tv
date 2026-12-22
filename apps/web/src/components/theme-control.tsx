"use client";

import { useTheme } from "next-themes";
import { useSyncExternalStore } from "react";

const labelsByLanguage = {
  en: { label: "Theme", system: "System", light: "Light", dark: "Dark" },
  "pt-BR": { label: "Tema", system: "Sistema", light: "Claro", dark: "Escuro" },
};

const choices = ["system", "light", "dark"] as const;
const subscribe = () => () => {};

export function ThemeControl({
  language = "en",
}: {
  language?: keyof typeof labelsByLanguage;
}) {
  const { theme, setTheme } = useTheme();
  const hydrated = useSyncExternalStore(subscribe, () => true, () => false);
  const labels = labelsByLanguage[language];

  return (
    <label className="flex items-center gap-2 text-sm text-muted-foreground">
      {labels.label}
      <select
        className="h-9 rounded-md border border-input bg-background px-2 text-foreground shadow-xs focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50"
        disabled={!hydrated}
        value={hydrated ? theme : "system"}
        onChange={(event) => setTheme(event.target.value)}
      >
        {choices.map((choice) => (
          <option key={choice} value={choice}>
            {labels[choice]}
          </option>
        ))}
      </select>
    </label>
  );
}
