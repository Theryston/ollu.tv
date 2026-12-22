import { presenceCityKey, type PresenceView } from "@ollu/contracts";
import { ChevronRight, MapPin } from "lucide-react";
import { useFormatter, useLocale, useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";
import {
  Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger,
} from "@/components/ui/dialog";
import { cityName, countryName } from "@/features/presence/location-name";

function OriginSummary({ view, stale }: { view: PresenceView; stale: boolean }) {
  const t = useTranslations("home");
  const locale = useLocale();
  const format = useFormatter();
  const { origin, group } = view;
  const countries = Object.entries(view.countries)
    .map(([code, count]) => ({ code, count, name: countryName(code, locale) }))
    .sort((a, b) => b.count - a.count || a.name.localeCompare(b.name, locale));
  const cities = view.cities
    .map((item) => ({ ...item, name: countryName(item.country, locale) }))
    .sort((a, b) => b.count - a.count || a.name.localeCompare(b.name, locale) || a.city.localeCompare(b.city, locale));

  return (
    <>
      <DialogHeader>
        <DialogTitle>{t("origins.title")}</DialogTitle>
        <DialogDescription>
          {t(`rooms.${group.countryRoom}`)} · {t(`modes.${group.mode}`)} ·{" "}
          <span aria-live="polite" className="font-semibold text-primary">
            {t(stale ? "presence.stale" : "presence.online", { count: view.online })}
          </span>
        </DialogDescription>
      </DialogHeader>
      <div className="flex items-center gap-3 rounded-lg bg-muted p-3">
        <MapPin aria-hidden className="size-5 shrink-0 text-primary" />
        <div className="text-sm [overflow-wrap:anywhere]">
          <p className="font-semibold">
            {t("origins.you")} ·{" "}
            {origin.precision === "city" && `${cityName(origin)}, `}
            {origin.precision === "unknown"
              ? t("origins.unknown")
              : countryName(origin.country, locale)}
          </p>
          {origin.precision !== "unknown" && (
            <p className="mt-0.5 text-xs text-muted-foreground">
              {origin.precision === "city" && origin.simulated
                ? t("origins.testCity") : t(`origins.${origin.precision}`)}
            </p>
          )}
        </div>
      </div>
      <p className="text-[13px] leading-relaxed text-muted-foreground">{t("origins.notice")}</p>
      {cities.length > 0 && (
        <section>
          <h3 className="text-xs font-semibold text-muted-foreground">{t("origins.cities")}</h3>
          <ul aria-label={t("origins.cities")} className="divide-y divide-divider text-sm">
            {cities.map((item) => (
              <li key={presenceCityKey(item)} className="flex items-baseline justify-between gap-3 py-2">
                <span className="[overflow-wrap:anywhere]">{cityName(item)}, {item.name}</span>{" "}
                <strong className="font-semibold tabular-nums">{format.number(item.count)}</strong>
              </li>
            ))}
          </ul>
        </section>
      )}
      {countries.length ? (
        <section>
          <h3 className="text-xs font-semibold text-muted-foreground">{t("origins.list")}</h3>
          <ul aria-label={t("origins.list")} className="divide-y divide-divider text-sm">
            {countries.map(({ code, name, count }) => (
              <li key={code} className="flex items-baseline justify-between gap-3 py-2">
                {name} <strong className="font-semibold tabular-nums">{format.number(count)}</strong>
              </li>
            ))}
          </ul>
        </section>
      ) : (
        <p className="text-sm">{t("origins.empty")}</p>
      )}
    </>
  );
}

export function OriginDetails({ view, stale }: { view: PresenceView; stale: boolean }) {
  const t = useTranslations("home.origins");
  return (
    <Dialog>
      <DialogTrigger asChild>
        <Button variant="link" size="sm" className="gap-1 text-[13px] has-[>svg]:px-1 max-[761px]:min-h-11">
          {t("open")}
          <ChevronRight aria-hidden className="size-3.5" />
        </Button>
      </DialogTrigger>
      <DialogContent>
        <OriginSummary view={view} stale={stale} />
      </DialogContent>
    </Dialog>
  );
}
