import type { MatchView } from "@ollu/contracts";
import { useLocale, useTranslations } from "next-intl";
import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { countryName } from "@/features/presence/location-name";
import { ChangeSearch, type SearchChoices } from "./change-search";

type Props = SearchChoices & {
  active: Exclude<MatchView, { status: "idle" }> | null;
  cancel: () => void;
};

function elapsed(startedAt: number) {
  return Math.max(0, Math.floor((Date.now() - startedAt) / 1_000));
}

export function SearchControls({ group, active, cancel, available, change }: Props) {
  const t = useTranslations("home");
  const locale = useLocale();
  const startedAt = active && "startedAt" in active ? active.startedAt : null;
  const [seconds, setSeconds] = useState(() => startedAt ? elapsed(startedAt) : 0);
  useEffect(() => {
    if (!startedAt) return;
    const timer = setInterval(() => setSeconds(elapsed(startedAt)), 250);
    return () => clearInterval(timer);
  }, [startedAt]);
  return (
    <div className="grid min-w-0 content-center gap-3 p-4">
      <div className="flex items-center justify-between gap-3">
        <h3 className="text-xl font-semibold" aria-live="polite">
          {active ? t("search.searching") : t("search.starting")}
        </h3>
        <span role="timer" className="font-mono text-sm text-muted-foreground">
          {[Math.floor(seconds / 60), seconds % 60].map((n) => String(n).padStart(2, "0")).join(":")}
        </span>
      </div>
      <p className="text-sm font-medium">{countryName(group.countryRoom, locale)} · {t(`modes.${group.mode}`)}</p>
      {active?.status === "searching" && active.controls && seconds >= 20 && (
        <ChangeSearch key={active.searchId} group={group} available={available} change={change} />
      )}
      {active && !active.controls ? (
        <p className="text-sm text-muted-foreground">{t("search.otherTab")}</p>
      ) : (
        <Button type="button" variant="outline" className="min-h-11" onClick={cancel}>{t("search.cancel")}</Button>
      )}
    </div>
  );
}
