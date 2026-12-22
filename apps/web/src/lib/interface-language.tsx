"use client";

import {
  createContext,
  useContext,
  useEffect,
  useSyncExternalStore,
  type ReactNode,
} from "react";
import { useBrowserPreference } from "./browser-preference";

export const INTERFACE_LANGUAGES = ["en", "pt-BR"] as const;
export type InterfaceLanguage = (typeof INTERFACE_LANGUAGES)[number];
const DEFAULT_LANGUAGE: InterfaceLanguage = "en";

export function isInterfaceLanguage(value: unknown): value is InterfaceLanguage {
  return INTERFACE_LANGUAGES.some((language) => language === value);
}

function getBrowserLanguage(): InterfaceLanguage {
  const preferences = navigator.languages.length ? navigator.languages : [navigator.language];
  for (const preference of preferences) {
    const language = preference.split("-")[0].toLowerCase();
    if (language === "pt") return "pt-BR";
    if (language === "en") return "en";
  }
  return DEFAULT_LANGUAGE;
}

function subscribeToBrowserLanguage(update: () => void) {
  window.addEventListener("languagechange", update);
  return () => window.removeEventListener("languagechange", update);
}

const InterfaceLanguageContext = createContext<{
  language: InterfaceLanguage;
  setLanguage: (language: InterfaceLanguage) => void;
} | null>(null);

export function InterfaceLanguageProvider({ children }: { children: ReactNode }) {
  const browserLanguage = useSyncExternalStore(
    subscribeToBrowserLanguage,
    getBrowserLanguage,
    () => DEFAULT_LANGUAGE,
  );
  const [manualLanguage, setLanguage] = useBrowserPreference(
    "ollu.interface-language",
    isInterfaceLanguage,
  );
  const language = manualLanguage ?? browserLanguage;

  useEffect(() => {
    document.documentElement.lang = language;
  }, [language]);

  return (
    <InterfaceLanguageContext.Provider value={{ language, setLanguage }}>
      {children}
    </InterfaceLanguageContext.Provider>
  );
}

export function useInterfaceLanguage() {
  const context = useContext(InterfaceLanguageContext);
  if (!context) {
    throw new Error("The Interface Language provider is missing.");
  }
  return context;
}
