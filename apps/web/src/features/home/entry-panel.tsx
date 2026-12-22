"use client";

import { countryRoomSchema, modeSchema, type CountryRoom, type Mode } from "@ollu/contracts";
import { Check, MessageSquareMore, Mic, Video } from "lucide-react";
import dynamic from "next/dynamic";
import { useTranslations } from "next-intl";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { useCountryRoomSuggestion } from "@/features/country-room/suggestion";
import { useBrowserPreference } from "@/lib/browser-preference";
import { EntryDialog } from "./entry-dialog";
import { MatchPreview } from "./match-preview";
import { usePresence } from "./use-presence";

const PresenceSimulator = process.env.NODE_ENV === "development"
  ? dynamic(() => import("./presence-simulator"), { ssr: false }) : null;

const modes = [
  { value: "text", icon: MessageSquareMore },
  { value: "voice", icon: Mic },
  { value: "video", icon: Video },
] as const;

function isMode(value: unknown): value is Mode {
  return modeSchema.safeParse(value).success;
}

export function EntryPanel() {
  const t = useTranslations("home");
  const [manualRoom, selectRoom] = useBrowserPreference(
    "ollu.country-room",
    (value): value is CountryRoom => countryRoomSchema.safeParse(value).success,
  );
  const [savedMode, selectMode] = useBrowserPreference("ollu.mode", isMode);
  const suggestion = useCountryRoomSuggestion(manualRoom === null);
  const preferred = { countryRoom: manualRoom ?? suggestion.data ?? "BR", mode: savedMode ?? "text" };
  const ready = manualRoom !== undefined && (manualRoom !== null || !suggestion.isPending);
  const { presence, select, group, simulator } = usePresence(preferred, ready, (group) => {
    // Correct stale saved choices without turning suggestions into manual picks.
    if (manualRoom && manualRoom !== group.countryRoom) selectRoom(group.countryRoom);
    if (savedMode && savedMode !== group.mode) selectMode(group.mode);
  });
  const { countryRoom: room, mode } = group;
  const modeLabel = t(`modes.${mode}`);

  function chooseRoom(countryRoom: CountryRoom) {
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
          <div className="grid content-center gap-4 p-3.5 min-[761px]:gap-[22px] min-[761px]:p-[23px]">
            <div>
              <p id="room-label" className="mb-2 text-[13px] font-[650]">
                {t("room")}
              </p>
              <RadioGroup
                aria-labelledby="room-label"
                className="grid-cols-2 gap-1.5"
                value={room}
                onValueChange={(value) => chooseRoom(countryRoomSchema.parse(value))}
              >
                {countryRoomSchema.options.map((code) => (
                  <RadioGroupItem
                    key={code}
                    value={code}
                    className="group text-left data-[state=checked]:font-semibold max-[390px]:gap-1.5 max-[390px]:px-2 max-[390px]:text-xs"
                    onClick={() => {
                      // A visitor can explicitly choose the already suggested room.
                      if (code === room) chooseRoom(code);
                    }}
                  >
                    <span
                      aria-hidden
                      className="font-mono text-[11px] text-muted-foreground group-data-[state=checked]:text-primary"
                    >
                      {code}
                    </span>
                    {t(`rooms.${code}`)}
                    {room === code && (
                      <Check
                        aria-hidden
                        className="ml-auto size-3.5 shrink-0 text-primary max-[430px]:hidden"
                      />
                    )}
                  </RadioGroupItem>
                ))}
              </RadioGroup>
            </div>
            <div>
              <p id="mode-label" className="mb-2 text-[13px] font-[650]">
                {t("mode")}
              </p>
              <RadioGroup
                aria-labelledby="mode-label"
                className="grid-cols-3 gap-1.5"
                value={mode}
                onValueChange={(value) => {
                  if (!isMode(value)) return;
                  selectMode(value);
                  select(ready ? { countryRoom: room, mode: value } : { mode: value });
                }}
              >
                {modes.map(({ value, icon: Icon }) => (
                  <RadioGroupItem
                    key={value}
                    value={value}
                    className="group justify-center gap-1.5 px-1.5 data-[state=checked]:font-semibold max-[361px]:gap-1 max-[361px]:text-xs"
                  >
                    <Icon
                      aria-hidden
                      strokeWidth={1.6}
                      className="size-[17px] shrink-0 group-data-[state=checked]:text-primary max-[361px]:size-4"
                    />
                    {t(`modes.${value}`)}
                  </RadioGroupItem>
                ))}
              </RadioGroup>
            </div>
            <EntryDialog summary={`${t(`rooms.${room}`)} · ${modeLabel}`} />
          </div>
          <MatchPreview room={room} mode={modeLabel} presence={presence} />
        </CardContent>
      </Card>
      {PresenceSimulator && simulator && (
        <PresenceSimulator socket={simulator} group={group} ready={presence.status === "live"}
          viewer={presence.view?.origin} />
      )}
    </section>
  );
}
