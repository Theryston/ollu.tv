import { countryRoomSchema, type CountryRoom } from "@ollu/contracts";
import { useLocale, useTranslations } from "next-intl";
import { useId, useMemo } from "react";
import { Select, SelectContent, SelectItem, SelectTrigger } from "@/components/ui/select";
import { countryName } from "@/features/presence/location-name";

type Props = {
  room: CountryRoom;
  available: readonly CountryRoom[];
  ready: boolean;
  live: boolean;
  onSelect: (country: CountryRoom) => void;
};

export function CountryPicker({ room, available, ready, live, onSelect }: Props) {
  const t = useTranslations("home");
  const label = useId();
  const locale = useLocale();
  const options = useMemo(() => available.map((code) => ({ code, name: countryName(code, locale) }))
    .sort((a, b) => a.name.localeCompare(b.name, locale)), [available, locale]);
  const selected = countryName(room, locale);
  const active = available.includes(room);

  return (
    <div className="min-w-0">
      <p id={label} className="mb-2 text-[13px] font-[650]">{t("room")}</p>
      <Select value={ready ? room : ""} disabled={!options.length}
        onValueChange={(code) => onSelect(countryRoomSchema.parse(code))}>
        <SelectTrigger
          aria-labelledby={label}
          title={selected}
          className="w-full min-w-0 gap-2.5 text-[13px] font-semibold data-[size=default]:h-[46px] enabled:border-selected-border enabled:bg-accent enabled:text-accent-foreground"
        >
          <span aria-hidden className="font-mono text-[11px] text-primary">{room}</span>
          <span className="min-w-0 flex-1 truncate text-left">{selected}</span>
          {live && !active && <span className="text-xs font-normal text-muted-foreground">{t("noVisitors")}</span>}
        </SelectTrigger>
        <SelectContent position="popper" className="max-h-72 w-[var(--radix-select-trigger-width)]">
          {options.map(({ code, name }) => (
            <SelectItem key={code} value={code} textValue={name} className="text-[13px]">
              <span aria-hidden className="font-mono text-[11px] text-muted-foreground">{code}</span>
              {name}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </div>
  );
}
