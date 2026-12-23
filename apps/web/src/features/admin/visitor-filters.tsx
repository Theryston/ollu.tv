"use client";

import { countryRoomSchema, visitorActivitySchema, type AdminVisitorQuery } from "@ollu/contracts";
import { SlidersHorizontal, X } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { countryName } from "@/features/presence/location-name";

const fields = visitorActivitySchema.keyof().options;
const selectStyle = "h-11 w-full min-w-0 rounded-md border border-input bg-card px-3 text-sm focus-visible:outline-ring";

const options = {
  mode: { calls: "mode_calls", voice: "mode_voice", video: "mode_video", text: "mode_text" },
  media: { any: "media_any", once: "media_once", photo: "media_photo", video: "media_video" },
  reports: { sent: "reports_sent", received: "reports_received" },
  age: { confirmed: "age_confirmed", unconfirmed: "age_unconfirmed" },
} as const;

type Props = { filters: AdminVisitorQuery; apply: (value: AdminVisitorQuery) => void };

function base({ status, search }: AdminVisitorQuery) {
  return { page: 1, status, search };
}

export function FilterChips({ filters, apply }: Props) {
  const t = useTranslations("filters");
  const locale = useLocale();
  const selected = fields.filter(key => filters[key]);
  if (!selected.length) return null;
  return (
    <div className="flex flex-wrap gap-2 px-3 pb-3 sm:px-4">
      {selected.map(key => {
        const value = filters[key]!;
        const label = key === "minutes" ? t("longer", { count: Number(value) })
          : key === "city" ? value : key === "country" ? countryName(countryRoomSchema.parse(value), locale)
          : t(Object.entries(options[key]).find(([id]) => id === value)?.[1] ?? "any");
        return (
          <Button type="button" variant="outline" key={key} className="h-auto min-h-9 max-w-full rounded-full bg-accent px-3 text-xs"
            aria-label={t("remove", { label })} onClick={() => {
              const next = { ...filters, page: 1 };
              delete next[key];
              apply(next);
            }}>
            <span className="truncate">{label}</span><X className="size-3.5" />
          </Button>
        );
      })}
    </div>
  );
}

export function VisitorFilters({ filters, apply }: Props) {
  const [open, show] = useState(false);
  const [textOnly, setTextOnly] = useState(false);
  const t = useTranslations("filters");
  const locale = useLocale();
  const count = fields.filter(key => filters[key]).length;
  function choice(key: "mode" | "media" | "reports" | "age") {
    return (
      <label className="grid min-w-0 gap-2 text-sm font-medium">
        {t(key)}
        <select name={key} className={selectStyle} defaultValue={filters[key] ?? ""}
          onChange={key === "mode" ? e => setTextOnly(e.target.value === "text") : undefined}>
          <option value="">{t("any")}</option>
          {Object.entries(options[key]).map(([value, label]) => (
            <option key={value} value={value}>{t(label)}</option>
          ))}
        </select>
      </label>
    );
  }
  return (
    <Dialog open={open} onOpenChange={next => { show(next); setTextOnly(filters.mode === "text"); }}>
      <DialogTrigger asChild>
        <Button type="button" variant="outline" className="h-11">
          <SlidersHorizontal aria-hidden />{t("title")}{count > 0 && <span className="rounded-full bg-primary px-2 text-primary-foreground">{count}</span>}
        </Button>
      </DialogTrigger>
      <DialogContent className="max-h-[92dvh] grid-cols-[minmax(0,1fr)] gap-0 overflow-hidden p-0 sm:max-w-xl sm:p-0 grid-rows-[auto_minmax(0,1fr)]">
        <DialogHeader className="border-b border-divider px-5 py-4 text-left">
          <DialogTitle className="text-xl sm:text-2xl">{t("title")}</DialogTitle>
          <DialogDescription>{t("hint")}</DialogDescription>
        </DialogHeader>
        <form className="grid min-h-0 grid-rows-[minmax(0,1fr)_auto]" onSubmit={event => {
          event.preventDefault();
          event.stopPropagation();
          const input = Object.fromEntries([...new FormData(event.currentTarget)].filter(([, value]) => String(value).trim()));
          if (input.minutes) input.minutes = String(Number(input.minutes));
          apply({ ...base(filters), ...visitorActivitySchema.parse(input) });
          show(false);
        }}>
          <div className="grid min-h-0 gap-5 overflow-y-auto scroll-py-5 p-5">
            <fieldset className="grid min-w-0 gap-4 sm:grid-cols-2">
              <legend className="mb-3 font-semibold">{t("activity")}</legend>
              {choice("mode")}
              <label className="grid gap-2 text-sm font-medium">
                {t("minutes")}
                <Input disabled={textOnly} type="number" inputMode="numeric" min="0" max="999999" name="minutes"
                  defaultValue={filters.minutes} placeholder={t("noLimit")} className="h-11" />
              </label>
              {choice("media")}
            </fieldset>
            <fieldset className="grid min-w-0 gap-4 sm:grid-cols-2">
              <legend className="mb-3 font-semibold">{t("location")}</legend>
              <label className="grid min-w-0 gap-2 text-sm font-medium">
                {t("country")}
                <select name="country" className={selectStyle} defaultValue={filters.country ?? ""}>
                  <option value="">{t("any")}</option>
                  {open && countryRoomSchema.options.map(code => ({ code, name: countryName(code, locale) }))
                    .sort((a, b) => a.name.localeCompare(b.name, locale))
                    .map(({ code, name }) => <option key={code} value={code}>{name}</option>)}
                </select>
              </label>
              <label className="grid min-w-0 gap-2 text-sm font-medium">
                {t("city")}<Input name="city" defaultValue={filters.city} maxLength={100} className="h-11" placeholder="Salvador" />
              </label>
            </fieldset>
            <fieldset className="grid min-w-0 gap-4 sm:grid-cols-2">
              <legend className="mb-3 font-semibold">{t("access")}</legend>
              {choice("reports")}{choice("age")}
            </fieldset>
          </div>
          <div className="flex flex-wrap items-center justify-between gap-2 border-t border-divider p-4">
            <Button type="button" variant="ghost" className="h-11" onClick={() => { apply(base(filters)); show(false); }}>{t("reset")}</Button>
            <Button className="h-11" type="submit">{t("apply")}</Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}
