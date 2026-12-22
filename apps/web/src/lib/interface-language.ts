export const INTERFACE_LANGUAGES = ["en", "pt-BR"] as const;
export type InterfaceLanguage = (typeof INTERFACE_LANGUAGES)[number];
const DEFAULT_LANGUAGE: InterfaceLanguage = "en";

export function isInterfaceLanguage(value: unknown): value is InterfaceLanguage {
  return INTERFACE_LANGUAGES.some((language) => language === value);
}

const languageRange = /^([a-z]+)(?:-[a-z0-9]+)*(?:\s*;\s*q=(0(?:\.\d{0,3})?|1(?:\.0{0,3})?))?$/i;

export function getRequestInterfaceLanguage(acceptLanguage: string | null): InterfaceLanguage {
  let language = DEFAULT_LANGUAGE;
  let bestQuality = 0;
  for (const entry of (acceptLanguage ?? "").split(",")) {
    const match = languageRange.exec(entry.trim());
    if (!match) continue;
    const primaryTag = match[1].toLowerCase();
    if (primaryTag !== "en" && primaryTag !== "pt") continue;
    const quality = Number(match[2] ?? 1);
    if (quality > bestQuality) {
      language = primaryTag === "pt" ? "pt-BR" : "en";
      bestQuality = quality;
    }
  }
  return language;
}
