"use client";

import { countryRoomSchema, type CountryRoom, type PresenceGroup, type VisitorOrigin } from "@ollu/contracts";
import {
  simulationCities, simulationLimit, simulationResultSchema, type SimulationCommand,
} from "@ollu/contracts/simulation";
import { useMutation } from "@tanstack/react-query";
import { FlaskConical, MapPin, Plus, Users } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { useMemo, useState, type ReactNode } from "react";
import type { Socket } from "socket.io-client";
import { Button } from "@/components/ui/button";
import {
  Dialog, DialogClose, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger,
} from "@/components/ui/dialog";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { countryName } from "@/features/presence/location-name";

const cities = Object.entries(simulationCities);
const cityOptions = cities.map(([key, { city, country }]) => (
  <SelectItem key={key} value={key}>{city} · {country}</SelectItem>
));

function Picker({ label, value, change, children, disabled }: {
  label: string; value: string; change: (value: string) => void; children: ReactNode; disabled: boolean;
}) {
  return (
    <Select value={value} onValueChange={change} disabled={disabled}>
      <SelectTrigger aria-label={label} className="w-full min-w-0 data-[size=default]:h-11">
        <SelectValue className="min-w-0 truncate" />
      </SelectTrigger>
      <SelectContent position="popper" className="max-h-64 w-[var(--radix-select-trigger-width)]">
        {children}
      </SelectContent>
    </Select>
  );
}

function CountryOptions() {
  const locale = useLocale();
  return useMemo(() => countryRoomSchema.options.map((code) => ({ code, name: countryName(code, locale) }))
    .sort((a, b) => a.name.localeCompare(b.name, locale))
    .map(({ code, name }) => <SelectItem key={code} value={code}>{name}</SelectItem>), [locale]);
}

export default function PresenceSimulator({ socket, group, ready, viewer, open, onOpenChange }: {
  open: boolean; onOpenChange: (open: boolean) => void;
  socket: Socket; group: PresenceGroup; ready: boolean; viewer?: VisitorOrigin;
}) {
  const t = useTranslations("simulation");
  const home = useTranslations("home");
  const [origin, setOrigin] = useState("auto");
  const [count, setCount] = useState(0);
  const [city, setCity] = useState<string>();
  const [target, setTarget] = useState<CountryRoom>();
  const [quantity, setQuantity] = useState("1");
  const [queued, setQueued] = useState(false);
  const localCities = cities.filter(([, city]) => city.country === group.countryRoom).map(([key]) => key);
  const destination = city ?? localCities[0] ?? group.countryRoom;
  const countryOnly = countryRoomSchema.safeParse(origin).success;
  const visitorCountryOnly = countryRoomSchema.safeParse(destination).success;
  const viewerCountry = viewer?.precision === "unknown" ? undefined : viewer?.country;
  // The simulator can accept another command before the next presence batch.
  const homeCountry = origin === "auto" ? viewerCountry : simulationCities[origin]?.country ?? origin;
  const visitorTarget = target ?? countryRoomSchema.safeParse(homeCountry).data ?? group.countryRoom;
  const visitorGroup = { countryRoom: visitorTarget, mode: group.mode };
  const { mutate, isPending, isError } = useMutation({
    mutationFn: async (command: SimulationCommand) => {
      const response: unknown = await socket.timeout(5000).emitWithAck("dev:presence", command);
      const result = simulationResultSchema.parse(response);
      if (!result.ok) throw new Error("Simulation command rejected");
      return result.count;
    },
    onSuccess(total, command) {
      setCount(total);
      if (command.action === "origin") {
        setOrigin(command.location);
        setTarget(undefined);
      }
    },
  });
  const busy = !ready || isPending;
  const remaining = simulationLimit - count;
  const changeOrigin = (location: string) => mutate({ action: "origin", location });
  const add = (locations: string[]) => mutate({
    action: "add", availability: queued ? "queued" : "online", group: visitorGroup, locations,
  });

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <div className="mt-2 flex justify-end">
        <DialogTrigger asChild>
          <Button variant="ghost" size="sm" className="min-h-11 text-xs text-muted-foreground">
            <FlaskConical aria-hidden className={count || origin !== "auto" ? "text-primary" : ""} />
            {t("open")}
            {count > 0 && <span className="font-mono text-primary">+{count}</span>}
          </Button>
        </DialogTrigger>
      </div>
      <DialogContent className="grid-cols-[minmax(0,1fr)] gap-5">
        <DialogHeader className="gap-1.5">
          <DialogTitle className="text-xl">{t("open")}</DialogTitle>
          <DialogDescription>{t("description")}</DialogDescription>
        </DialogHeader>
        <div className="grid min-w-0 gap-2">
          <p className="flex items-center gap-2 text-sm font-semibold">
            <MapPin aria-hidden className="size-4 text-primary" />{t("mine")}
          </p>
          <Picker label={t("mine")} disabled={busy} value={countryOnly ? "country" : origin}
            change={(value) => changeOrigin(value === "country" ? group.countryRoom : value)}>
            <SelectItem value="auto">{t("automatic")}</SelectItem>
            <SelectItem value="country">{t("country")}</SelectItem>
            <SelectItem value="unknown">{t("unknown")}</SelectItem>
            {cityOptions}
          </Picker>
          {countryOnly && (
            <Picker label={t("selectCountry")} disabled={busy} value={origin} change={changeOrigin}>
              <CountryOptions />
            </Picker>
          )}
        </div>
        <div className="grid min-w-0 gap-2 border-t border-divider pt-4">
          <p className="flex items-center gap-2 text-sm font-semibold">
            <Users aria-hidden className="size-4 shrink-0 text-primary" />
            {t("visitors", { mode: home(`modes.${group.mode}`) })}
          </p>
          <RadioGroup aria-label={t("availability")} className="grid-cols-2 gap-2" disabled={busy}
            value={queued ? "queued" : "online"} onValueChange={(value) => setQueued(value === "queued")}>
            {(["online", "queued"] as const).map((value) => (
              <RadioGroupItem key={value} value={value}
                className="justify-center px-1 data-[state=checked]:font-semibold">
                {t(value)}
              </RadioGroupItem>
            ))}
          </RadioGroup>
          <div className="grid grid-cols-[minmax(0,1fr)_4.5rem] gap-2">
            <Picker label={t("location")} disabled={busy} value={visitorCountryOnly ? "country" : destination}
              change={(value) => setCity(value === "country" ? group.countryRoom : value)}>
              <SelectItem value="country">{t("country")}</SelectItem>
              {cityOptions}
            </Picker>
            <Picker label={t("quantity")} disabled={busy} value={quantity} change={setQuantity}>
              {[1, 2, 3, 5, 10, 25, 50].map((n) => (
                <SelectItem key={n} value={String(n)}>{n}</SelectItem>
              ))}
            </Picker>
          </div>
          {visitorCountryOnly && (
            <Picker label={t("visitorCountry")} disabled={busy} value={destination} change={setCity}>
              <CountryOptions />
            </Picker>
          )}
          <p className="mt-1 text-xs text-muted-foreground">{t("target")}</p>
          <Picker label={t("target")} disabled={busy} value={visitorTarget}
            change={(value) => setTarget(countryRoomSchema.parse(value))}>
            <CountryOptions />
          </Picker>
          <div className="grid gap-2 min-[460px]:grid-cols-[auto_1fr]">
            <Button className="min-h-11" disabled={busy || remaining < Number(quantity)}
              onClick={() => add(Array<string>(Number(quantity)).fill(destination))}>
              <Plus aria-hidden />{t("add")}
            </Button>
            {localCities.length > 1 && (
              <Button variant="outline" className="min-h-11" disabled={busy || remaining < localCities.length}
                onClick={() => add(localCities)}>
                {t("distribute", { count: localCities.length })}
              </Button>
            )}
          </div>
          <div className="flex flex-wrap items-center justify-between gap-x-2 text-xs">
            <span aria-live="polite" className="text-muted-foreground">{t("total", { count })}</span>
            <Button variant="link" className="min-h-11 px-0 text-xs" disabled={busy || !count}
              onClick={() => mutate({ action: "clear" })}>
              {t("remove")}
            </Button>
          </div>
          {remaining < Math.max(Number(quantity), localCities.length) && (
            <p className="text-xs text-muted-foreground">{t("limit", { limit: simulationLimit })}</p>
          )}
          {isError && <p role="alert" className="text-sm text-destructive">{t("failed")}</p>}
        </div>
        <DialogClose asChild>
          <Button variant="secondary" className="min-h-11">{t("close")}</Button>
        </DialogClose>
      </DialogContent>
    </Dialog>
  );
}
