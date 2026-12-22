import type { MatchView, PresenceGroup } from "@ollu/contracts";
import { useLocale, useTranslations } from "next-intl";
import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { countryName } from "@/features/presence/location-name";
import { ChangeSearch, type SearchChoices } from "./change-search";

type Props = SearchChoices & {
  active: Exclude<MatchView, { status: "idle" }> | null;
  disconnected: boolean;
  timerStart: number | undefined;
  failed: boolean;
  cancel: () => void;
  next: () => void;
  leave: () => void;
  transfer: () => void;
  start: (group: PresenceGroup) => void;
};

export function SearchControls({ group, active, timerStart, disconnected, failed, cancel, next, leave, start, transfer, available, change }: Props) {
  const t = useTranslations("home");
  const locale = useLocale();
  const [now, setNow] = useState(() => performance.now());
  const seconds = timerStart === undefined ? 0 : Math.max(0, Math.floor((now - timerStart) / 1_000));
  useEffect(() => {
    if (timerStart === undefined) return;
    const timer = setInterval(() => setNow(performance.now()), 250);
    return () => clearInterval(timer);
  }, [timerStart]);
  const paired = active && "pairId" in active;
  const partner = active && "partner" in active ? active.partner : null;
  const status = disconnected && active ? (paired ? "reconnecting" : "suspended") : active?.status ?? "starting";
  const title = partner ? `${t(`search.${status}`)} — Ollu.tv` : null;
  useEffect(() => {
    if (!title) return;
    const previous = document.title;
    document.title = title;
    return () => {
      if (document.title === title) document.title = previous;
    };
  }, [title]);

  return (
    <div className="grid min-w-0 content-center gap-3 p-4">
      <div className="flex items-center justify-between gap-3">
        <h3 className="text-xl font-semibold" aria-live="polite">
          {t(`search.${status}`)}
        </h3>
        {!paired && (
          <span role="timer" className="font-mono text-sm text-muted-foreground">
            {[Math.floor(seconds / 60), seconds % 60].map((n) => String(n).padStart(2, "0")).join(":")}
          </span>
        )}
      </div>
      {partner ? (
        <>
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
            <p className="text-sm font-medium wrap-anywhere">
              {[partner.city, countryName(partner.country, locale)].filter(Boolean).join(", ")}
            </p>
            {partner.simulated && (
              <span className="rounded-md bg-accent px-2 py-1 text-xs font-medium text-accent-foreground">
                {t("search.simulated")}
              </span>
            )}
          </div>
          <p className="text-sm text-muted-foreground">{t("search.limitation")}</p>
        </>
      ) : (
        <p className="text-sm font-medium">{countryName(group.countryRoom, locale)} · {t(`modes.${group.mode}`)}</p>
      )}
      {!disconnected && (active?.status === "searching" || active?.status === "waiting-for-new") && active.controls && seconds >= 20 && (
        <ChangeSearch key={active.searchId} group={group} available={available} change={change} />
      )}
      {failed && <p role="alert" className="text-sm text-destructive">{t("search.actionFailed")}</p>}
      {disconnected && active && (paired || !active.controls) ? null : active && !active.controls ? (
        <>
          {active.status !== "suspended" && (
            <p className="text-sm text-muted-foreground">{t(paired ? "search.controlledElsewhere" : "search.otherTab")}</p>
          )}
          <Button type="button" className="min-h-11" onClick={transfer}>{t("search.transfer")}</Button>
        </>
      ) : paired ? (
        <>
          {active.status === "departed" ? (
            <Button type="button" className="min-h-11" onClick={() => start(group)}>{t("search.again")}</Button>
          ) : (
            <Button type="button" className="min-h-11" onClick={next}>{t("search.next")}</Button>
          )}
          <Button type="button" variant="outline" className="min-h-11" onClick={leave}>
            {partner ? t("search.leave") : t("back")}
          </Button>
        </>
      ) : (
        <Button type="button" variant="outline" className="min-h-11" onClick={cancel}>{t("search.cancel")}</Button>
      )}
    </div>
  );
}
