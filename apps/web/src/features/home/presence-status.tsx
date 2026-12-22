import { useTranslations } from "next-intl";
import { OriginDetails } from "./origin-details";
import type { Presence } from "./use-presence";

export function PresenceStatus({ status, view }: Presence) {
  const t = useTranslations("home.presence");

  return (
    <div className="flex min-h-8 items-center justify-between gap-3 max-[761px]:min-h-11">
      <p
        role="status"
        aria-atomic="true"
        aria-label={t("label")}
        className={`flex items-center gap-2 text-[13px] leading-5 tabular-nums ${status === "live" ? "font-semibold" : "text-muted-foreground"}`}
      >
        {status === "live" && <span aria-hidden className="size-2 shrink-0 rounded-full bg-primary" />}
        {status === "live" && view && t("online", { count: view.online })}
        {status === "stale" && view && t("stale", { count: view.online })}
        {status === "stale" && !view && t("reconnecting")}
        {status === "loading" && t("loading")}
        {status === "unavailable" && t("unavailable")}
      </p>
      {view && <OriginDetails view={view} stale={status === "stale"} />}
    </div>
  );
}
