import { Skeleton } from "@/components/ui/skeleton";
import { useTranslations } from "next-intl";
import type { Presence } from "./use-presence";

export function PresenceStatus({ status, view, paired }: Presence & { paired: boolean }) {
  const t = useTranslations("home.presence");

  return (
    <p
      role="status"
      aria-atomic="true"
      aria-label={t("label")}
      className={`flex min-h-7 items-center gap-2 text-[13px] leading-5 tabular-nums ${status === "live" ? "font-semibold" : "text-muted-foreground"}`}
    >
      {status === "live" && <span aria-hidden className="size-2 shrink-0 rounded-full bg-primary" />}
      {status === "live" && view && t(paired ? "roomActivity" : "online", { count: view.online })}
      {status === "stale" && view && t("stale", { count: view.online })}
      {status === "stale" && !view && t("reconnecting")}
      {status === "loading" && <Skeleton className="h-4 w-32" label={t("loading")} />}
      {status === "unavailable" && t("unavailable")}
    </p>
  );
}
