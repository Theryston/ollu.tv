import { ChevronUp, Mic, Volume2 } from "lucide-react";
import { useTranslations } from "next-intl";
import { useEffect, useState, type ReactNode } from "react";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuRadioGroup,
  DropdownMenuRadioItem, DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import type { AudioDeviceKind } from "./call-preferences";
import type { AudioDeviceChoice } from "./speaker";

type Props = { kind: AudioDeviceKind; choice: AudioDeviceChoice };

function DeviceOptions({ kind, choice }: Props) {
  const t = useTranslations("conversation");
  const [devices, setDevices] = useState<MediaDeviceInfo[]>();
  const input = kind === "audioinput";
  const supported = input
    ? typeof navigator.mediaDevices?.getUserMedia === "function"
    : typeof HTMLMediaElement.prototype.setSinkId === "function";
  const Icon = input ? Mic : Volume2;
  useEffect(() => {
    const media = navigator.mediaDevices;
    if (!media?.enumerateDevices || !supported) return;
    let generation = 0;
    async function refresh() {
      const current = ++generation;
      const list = await media.enumerateDevices().catch(() => []);
      if (current === generation) {
        setDevices(list.filter(device => device.kind === kind && device.deviceId !== ""));
      }
    }
    void refresh();
    media.addEventListener?.("devicechange", refresh);
    return () => {
      generation++;
      media.removeEventListener?.("devicechange", refresh);
    };
  }, [kind, choice.label, supported]);

  const current = (!choice.id && choice.label) || devices?.find(device => device.deviceId === "default")?.label;
  const options = devices?.filter(device => device.deviceId !== "default");
  return (
    <>
      <div className="mb-1 flex items-center gap-2 border-b border-divider px-2 py-2 text-sm font-semibold">
        <Icon aria-hidden className="size-4 text-primary" />
        {t(input ? "selectMicrophone" : "selectSpeaker")}
      </div>
      <DropdownMenuRadioGroup value={choice.id}>
        <DropdownMenuRadioItem value="" disabled={!supported} onSelect={() => choice.select("")}>
          <span className="min-w-0 wrap-anywhere">
            {t("defaultAudioDevice")}
            {current && <span className="block text-xs text-muted-foreground">{current}</span>}
          </span>
        </DropdownMenuRadioItem>
        {options?.map(({ deviceId, label }, index) => (
          <DropdownMenuRadioItem key={deviceId} value={deviceId} onSelect={() => choice.select(deviceId)}>
            <span className="min-w-0 wrap-anywhere">{label || t(input ? "microphoneNumber" : "speakerNumber", { index: index + 1 })}</span>
          </DropdownMenuRadioItem>
        ))}
      </DropdownMenuRadioGroup>
      {choice.chooseOutput && <DropdownMenuItem className="min-h-11" onSelect={choice.chooseOutput}>
        {t("otherSpeaker")}
      </DropdownMenuItem>}
      {(!supported || (!options?.length && devices && !choice.chooseOutput && !current)) && (
        <p className="p-2 text-xs text-muted-foreground">{t(input ? "microphonePermission" : "speakerSystemSettings")}</p>
      )}
    </>
  );
}

export function AudioDeviceMenu({ kind, choice, children }: {
  kind: AudioDeviceKind;
  choice?: AudioDeviceChoice;
  children: ReactNode;
}) {
  const t = useTranslations("conversation");
  const title = t(kind === "audioinput" ? "selectMicrophone" : "selectSpeaker");
  return (
    <div className="flex [&>button:first-child]:rounded-r-none">
      {children}
      <DropdownMenu key={choice ? "active" : "inactive"}>
        <DropdownMenuTrigger asChild>
          <Button variant="outline" size="icon" disabled={!choice || choice.switching} aria-label={title}
            title={choice?.label || title}
            className="h-11 w-7 rounded-l-none rounded-r-lg border-l-0 bg-card text-muted-foreground shadow-none @[330px]:w-9 @[360px]:w-11 @[600px]:h-12 [&[data-state=open]>svg]:rotate-180">
            <ChevronUp aria-hidden className="size-4 transition-transform motion-reduce:transition-none" />
          </Button>
        </DropdownMenuTrigger>
        {choice && (
          <DropdownMenuContent side="top" sideOffset={8} collisionPadding={8} className="w-[min(19rem,calc(100vw-1rem))] rounded-xl">
            <DeviceOptions kind={kind} choice={choice} />
          </DropdownMenuContent>
        )}
      </DropdownMenu>
    </div>
  );
}
