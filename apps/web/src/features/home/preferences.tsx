"use client";

import { Globe } from "lucide-react";
import { hasLocale, useLocale, useTranslations } from "next-intl";
import { ThemeMenu } from "@/components/theme-menu";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { getPathname, usePathname } from "@/i18n/navigation";
import { routing } from "@/i18n/routing";

export function Preferences() {
  const t = useTranslations("common");
  const locale = useLocale();
  const pathname = usePathname();

  function changeLocale(value: string) {
    if (!hasLocale(routing.locales, value) || value === locale) return;
    // The locale owns the root document, including its language and initial theme script.
    window.location.replace(getPathname({ href: pathname, locale: value }) + window.location.search);
  }

  return (
    <div className="flex items-center gap-1 sm:gap-2">
      <ThemeMenu />
      <Select value={locale} onValueChange={changeLocale}>
        <SelectTrigger
          aria-label={t("language")}
          className="min-h-11 gap-1.5 border-border px-2 text-[13px] font-semibold shadow-none hover:bg-muted max-[361px]:text-xs sm:min-h-10 sm:gap-2.5 sm:px-3 dark:bg-transparent dark:hover:bg-muted"
        >
          <Globe aria-hidden className="size-[17px]" strokeWidth={1.6} />
          <SelectValue>{t(`languages.${locale}`)}</SelectValue>
        </SelectTrigger>
        <SelectContent position="popper" align="end">
          {routing.locales.map((value) => (
            <SelectItem key={value} value={value} lang={value}>
              {t(`languages.${value}`)}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </div>
  );
}
