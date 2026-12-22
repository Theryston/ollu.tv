import type { CountryRoom, PresenceGroup } from "@ollu/contracts";
import { useTranslations } from "next-intl";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import {
  Dialog, DialogClose, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger,
} from "@/components/ui/dialog";
import { CountryPicker } from "./country-picker";
import { ModePicker } from "./mode-picker";

export type SearchChoices = {
  group: PresenceGroup;
  available: CountryRoom[];
  change: (group: PresenceGroup) => void;
};

export function ChangeSearch({ group, available, change }: SearchChoices) {
  const t = useTranslations("home.search");
  const [draft, setDraft] = useState(group);
  const unchanged = draft.mode === group.mode && draft.countryRoom === group.countryRoom;
  const unavailable = draft.countryRoom !== group.countryRoom && !available.includes(draft.countryRoom);
  return (
    <Dialog onOpenChange={(open) => { if (open) setDraft(group); }}>
      <p className="text-sm text-muted-foreground">{t("waiting")}</p>
      <DialogTrigger asChild>
        <Button className="min-h-11">{t("change")}</Button>
      </DialogTrigger>
      <DialogContent className="grid-cols-1">
        <DialogHeader>
          <DialogTitle>{t("change")}</DialogTitle>
          <DialogDescription>{t("position")}</DialogDescription>
        </DialogHeader>
        <CountryPicker room={draft.countryRoom} available={available} ready live
          onSelect={(countryRoom) => setDraft({ ...draft, countryRoom })} />
        <ModePicker mode={draft.mode} onSelect={(mode) => setDraft({ ...draft, mode })} />
        <DialogClose asChild>
          <Button className="min-h-11" disabled={unchanged || unavailable} onClick={() => change(draft)}>
            {t("restart")}
          </Button>
        </DialogClose>
        <DialogClose asChild>
          <Button variant="outline" className="min-h-11">{t("keep")}</Button>
        </DialogClose>
      </DialogContent>
    </Dialog>
  );
}
