import type { InterfaceLanguage } from "@/lib/interface-language";

const attributionLabels = {
  en: "Country data by IPinfo",
  "pt-BR": "Dados de localização fornecidos pela IPinfo",
} satisfies Record<InterfaceLanguage, string>;

export function CountryLookupAttribution({
  language,
}: { language: InterfaceLanguage }) {
  if (process.env.NEXT_PUBLIC_IPINFO_ATTRIBUTION !== "true") return null;

  return (
    <a href="https://ipinfo.io/" className="mt-4 inline-block text-xs text-muted-foreground underline">
      {attributionLabels[language]}
    </a>
  );
}
