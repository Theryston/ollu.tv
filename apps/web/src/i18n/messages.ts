import en from "./messages/en.json";
import ptBR from "./messages/pt-BR.json";
import type { routing } from "./routing";

type InterfaceLanguage = (typeof routing.locales)[number];

export const messagesByLanguage = {
  en,
  "pt-br": ptBR,
} satisfies Record<InterfaceLanguage, typeof en>;

declare module "next-intl" {
  interface AppConfig {
    Locale: InterfaceLanguage;
    Messages: typeof en;
  }
}
