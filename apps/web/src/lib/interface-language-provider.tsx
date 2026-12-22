"use client";

import {
  createContext,
  useContext,
  useEffect,
  type ReactNode,
} from "react";
import { useBrowserPreference } from "./browser-preference";
import { isInterfaceLanguage, type InterfaceLanguage } from "./interface-language";

const InterfaceLanguageContext = createContext<{
  language: InterfaceLanguage;
  setLanguage: (language: InterfaceLanguage) => void;
} | null>(null);

export function InterfaceLanguageProvider({
  children,
  initialLanguage,
}: {
  children: ReactNode;
  initialLanguage: InterfaceLanguage;
}) {
  const [manualLanguage, setLanguage] = useBrowserPreference(
    "ollu.interface-language",
    isInterfaceLanguage,
  );
  const language = manualLanguage ?? initialLanguage;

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
