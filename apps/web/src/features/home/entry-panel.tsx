"use client";

import { countryRoomSchema, modeSchema, type CountryRoom, type Mode, type PresenceGroup } from "@ollu/contracts";
import dynamic from "next/dynamic";
import { useLocale, useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { useCountryRoomSuggestion } from "@/features/country-room/suggestion";
import { countryName } from "@/features/presence/location-name";
import { useBrowserPreference } from "@/lib/browser-preference";
import { CountryPicker } from "./country-picker";
import { EntryDialog } from "./entry-dialog";
import { MatchPreview } from "./match-preview";
import { ModePicker } from "./mode-picker";
import { SearchControls } from "./search-controls";
import { useSearchHistory } from "./use-search-history";
import { usePresence } from "./use-presence";

const PresenceSimulator = process.env.NODE_ENV === "development"
  ? dynamic(() => import("./presence-simulator"), { ssr: false }) : null;

function isMode(value: unknown): value is Mode {
  return modeSchema.safeParse(value).success;
}

export function EntryPanel() {
  const t = useTranslations("home");
  const locale = useLocale();
  const [manualRoom, selectRoom] = useBrowserPreference(
    "ollu.country-room",
    (value): value is CountryRoom => countryRoomSchema.safeParse(value).success,
  );
  const [savedMode, selectMode] = useBrowserPreference("ollu.mode", isMode);
  const suggestion = useCountryRoomSuggestion(manualRoom === null);
  const preferred = { countryRoom: manualRoom ?? suggestion.data ?? "BR", mode: savedMode ?? "text" };
  const ready = manualRoom !== undefined && (manualRoom !== null || !suggestion.isPending);
  const { presence, select, group, simulator, socket, available, search, enter, verifying, checkFailed } = usePresence(preferred, ready, (group) => {
    // Correct stale saved choices without turning suggestions into manual picks.
    if (manualRoom && manualRoom !== group.countryRoom) selectRoom(group.countryRoom);
    if (savedMode && savedMode !== group.mode) selectMode(group.mode);
  });
  const { countryRoom: room, mode } = group;
  const modeLabel = t(`modes.${mode}`);

  const summary = `${countryName(room, locale)} · ${modeLabel}`;
  const searchGroup = search.active?.group ?? search.starting;
  const searchState = search.active ?? (search.starting ? "starting" : "idle");
  useSearchHistory(search.active ? search.active.controls && "searchId" in search.active : !!search.starting, search.cancel);
  const canRetarget = presence.status === "live" && !search.starting && search.active?.controls &&
    (search.active.status === "searching" || search.active.status === "waiting-for-new");

  function changeSearch(next: PresenceGroup) {
    void search.change(next, () => {
      selectRoom(next.countryRoom);
      selectMode(next.mode);
      select(next);
    });
  }

  const controls = searchGroup && (
    <SearchControls timerStart={search.timerStart} group={searchGroup} active={search.active} cancel={search.cancel}
      disconnected={presence.status === "stale"} failed={!!search.failure}
      next={search.next} leave={search.leave} start={search.start} transfer={search.transfer}
      available={available} change={changeSearch} />
  );

  function chooseRoom(countryRoom: CountryRoom) {
    if (!available.includes(countryRoom)) return;
    if (searchGroup) {
      if (canRetarget) changeSearch({ ...searchGroup, countryRoom });
      return;
    }
    selectRoom(countryRoom);
    select({ countryRoom, mode });
  }

  return (
    <section id="entry" aria-labelledby="entry-title" className="scroll-mt-5">
      <Card className="gap-0 overflow-hidden py-0 shadow-none">
        <CardHeader className="flex min-h-[51px] flex-wrap items-center justify-between gap-x-3 gap-y-1 border-b border-divider bg-muted px-3.5 py-2 min-[761px]:px-[21px]">
          <h2
            id="entry-title"
            className="text-sm font-[620] tracking-tight max-[381px]:text-[13px]"
          >
            {t("join")}
          </h2>
          <span className="text-xs text-muted-foreground max-[381px]:text-[11px]">
            <strong className="font-semibold text-primary">18+</strong> ·{" "}
            <span className="max-[381px]:hidden">{t("guest")}</span>
            <span className="min-[381px]:hidden">{t("guestShort")}</span>
          </span>
        </CardHeader>
        <CardContent className="grid px-0 min-[761px]:grid-cols-[minmax(340px,1fr)_minmax(0,1.38fr)]">
          <div data-entry-form inert={!!searchGroup} aria-hidden={!!searchGroup}
            className="grid min-w-0 content-center gap-4 p-3.5 min-[761px]:gap-[22px] min-[761px]:p-[23px]">
            <CountryPicker room={room} available={available} ready={ready}
              live={presence.status === "live"} onSelect={chooseRoom} />
            <ModePicker mode={mode} onSelect={(value) => {
              selectMode(value);
              select({ mode: value });
            }} />
            <EntryDialog group={group} onStart={enter} verifying={verifying} summary={summary} />
            {!searchGroup && (search.failure || checkFailed) && (
              <div className="grid gap-2 text-sm">
                <p role="alert" className="text-destructive">
                  {search.failure === "unknown-origin" ? t("search.unknown")
                    : search.failure === "origin-changed" ? t("search.moved")
                    : search.failure === "selection-changed" ? t("search.changed", { summary })
                    : t("search.failed")}
                </p>
                {search.failure === "unknown-origin" && (
                  <Button variant="outline" className="min-h-11" onClick={() => search.retry(group)}>
                    {t("search.retry")}
                  </Button>
                )}
              </div>
            )}
          </div>
          <MatchPreview room={room} mode={modeLabel} presence={presence} available={available}
            onSelect={!searchGroup || canRetarget ? chooseRoom : undefined}
            searchState={searchState} controls={controls}
            conversation={{
              socket, failed: !!search.failure,
              next: search.active?.resuming ? undefined : search.next,
              leave: search.active?.resuming ? undefined : search.leave,
            }} />
        </CardContent>
      </Card>
      {PresenceSimulator && simulator && (
        <PresenceSimulator socket={simulator} group={group} ready={presence.status === "live"}
          viewer={presence.view?.origin} />
      )}
    </section>
  );
}
