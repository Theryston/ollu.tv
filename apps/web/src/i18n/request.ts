import { hasLocale } from "next-intl";
import { getRequestConfig } from "next-intl/server";
import { notFound } from "next/navigation";
import { locale as rootLocale } from "next/root-params";
import { messagesByLanguage } from "./messages";
import { routing } from "./routing";

export default getRequestConfig(async ({ locale: override }) => {
  const locale = override ?? await rootLocale();
  if (!hasLocale(routing.locales, locale)) notFound();

  const { simulation, ...messages } = messagesByLanguage[locale];
  return {
    locale,
    messages: process.env.NODE_ENV === "development" ? { ...messages, simulation } : messages,
  };
});
