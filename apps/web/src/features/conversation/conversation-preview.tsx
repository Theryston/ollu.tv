import type { ConversationScope, MatchPartner, Mode } from "@ollu/contracts";
import {
  Flag, LogOut, SwitchCamera, MessageSquareMore, Mic, MicOff, Phone, SkipForward, Video, VideoOff, Volume2, VolumeX,
} from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { createPortal } from "react-dom";
import { ThemeMenu } from "@/components/theme-menu";
import { Button } from "@/components/ui/button";
import {
  Dialog, DialogClose, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger,
} from "@/components/ui/dialog";
import { Wordmark } from "@/components/wordmark";
import { countryName } from "@/features/presence/location-name";
import { Link } from "@/i18n/navigation";
import { cn } from "@/lib/utils";
import type { CallView } from "./call-session";
import { AudioDeviceMenu } from "./audio-device-menu";
import { CallStage } from "./call-stage";
import { useCall } from "./use-call";
import { ChatPanel, type Message } from "./chat-panel";
import { useChat, type ConversationSocket } from "./use-chat";
import { useConversationEntrance } from "./use-conversation-entrance";
import { useConversationViewport } from "./use-conversation-viewport";

export type PreviewActions = {
  report?: () => void;
  reportControls?: HTMLDivElement | null;
  next?: () => void;
  leave?: () => void;
  actionError?: string;
  demo?: boolean;
  socket?: ConversationSocket;
};

type PreviewProps = PreviewActions & {
  mode: Mode;
  partner: MatchPartner;
  globeReady: boolean;
  scope?: ConversationScope;
  reconnecting?: boolean;
};

const modes = { text: MessageSquareMore, voice: Mic, video: Video };

function PreviewModes({ mode }: { mode: Mode }) {
  const t = useTranslations("home");
  return (
    <nav className="flex gap-0.5 rounded-lg border border-divider bg-muted p-0.5" aria-label={t("mode")}>
      {(["text", "voice", "video"] as const).map((value) => {
        const Icon = modes[value];
        const label = t(`modes.${value}`);
        return (
          <Link key={value} href={`/preview/${value}`} replace aria-label={label} title={label}
            className={cn(
              "flex min-h-11 min-w-11 items-center justify-center gap-2 rounded-md border border-transparent text-[13px] font-medium text-muted-foreground hover:text-foreground min-[860px]:min-h-9 min-[860px]:px-4",
              mode === value && "border-border bg-card font-semibold text-primary shadow-xs",
            )}
            aria-current={value === mode ? "page" : undefined}>
            <Icon size={17} aria-hidden />
            <span className="max-[860px]:hidden">{label}</span>
          </Link>
        );
      })}
    </nav>
  );
}

function LeaveDialog({ leave, compact }: { leave?: () => void; compact: boolean }) {
  const t = useTranslations("conversation");
  return (
    <Dialog>
      <DialogTrigger asChild>
        <button type="button" title={t("confirmLeave")} disabled={!leave}
          className="flex min-h-11 min-w-11 cursor-pointer items-center justify-center rounded-md outline-none hover:opacity-80 focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background">
          <Wordmark compact={compact} />
        </button>
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{t("leaveTitle")}</DialogTitle>
          <DialogDescription>{t("leaveDescription")}</DialogDescription>
        </DialogHeader>
        <div className="mt-2 flex flex-col gap-2 sm:flex-row sm:justify-end">
          <DialogClose asChild>
            <Button variant="outline" className="h-11">{t("stay")}</Button>
          </DialogClose>
          <DialogClose asChild>
            <Button variant="destructive" className="h-11 dark:bg-destructive dark:hover:bg-destructive/90" disabled={!leave} onClick={leave}>
              {t("confirmLeave")}
            </Button>
          </DialogClose>
        </div>
      </DialogContent>
    </Dialog>
  );
}

function PreviewHeader({ mode, demo, partner, leave, report }: Pick<PreviewProps, "mode" | "demo" | "partner" | "leave" | "report">) {
  const t = useTranslations("conversation");
  const home = useTranslations("home");
  const Icon = modes[mode];
  return (
    <header data-enter className="flex min-h-16 items-center justify-between group-data-keyboard/room:min-h-11 min-[860px]:grid min-[860px]:min-h-[clamp(70px,9vh,86px)] min-[860px]:grid-cols-[1fr_auto_1fr]">
      <div className="flex items-center gap-2 sm:gap-4">
        <LeaveDialog leave={leave} compact={!!demo || !!partner.simulated} />
        {partner.simulated && (
          <span className="rounded-md border border-divider bg-muted px-2 py-1 text-xs font-medium text-muted-foreground">
            {home("search.simulated")}
          </span>
        )}
      </div>
      {demo ? <PreviewModes mode={mode} /> : (
        <div className={cn("flex items-center gap-2 text-sm font-semibold", partner.simulated && "max-[550px]:hidden")}>
          <Icon size={18} aria-hidden className="text-primary" /> {home(`modes.${mode}`)}
        </div>
      )}
      <div className="flex items-center justify-end text-muted-foreground">
        <ThemeMenu />
        <Button data-report={report ? "" : undefined} variant="ghost" disabled={!report} onClick={report}
          className="disabled:opacity-90 max-[860px]:size-11 min-[860px]:ml-2 min-[860px]:border" aria-label={t("report")}>
          <Flag aria-hidden className="size-[17px]" /><span className="max-[860px]:hidden">{t("report")}</span>
        </Button>
      </div>
    </header>
  );
}

type DockProps = Pick<PreviewProps, "mode" | "next" | "leave"> & {
  call?: CallView;
  open: boolean;
  unread: number;
  toggleChat?: () => void;
};

function CallControls({ call, mode, open, unread, toggleChat, next, leave }: DockProps) {
  const t = useTranslations("conversation");
  const search = useTranslations("home.search");
  const EndIcon = mode === "text" ? LogOut : Phone;
  const toggle = !open && unread ? t("unread", { count: unread }) : t(open ? "hide" : "show");
  const unavailable = call?.microphoneState === "unavailable";
  const muted = call?.microphoneState === "muted";
  const mic = t(unavailable ? "retryMicrophone" : muted ? "unmuteMic" : "mic");
  const MicIcon = unavailable || muted ? MicOff : Mic;
  const missingCamera = call?.cameraState === "unavailable";
  const cameraOff = call?.cameraState === "off";
  const camera = t(missingCamera ? "retryCamera" : cameraOff ? "enableCamera" : "camera");
  const CameraIcon = missingCamera || cameraOff ? VideoOff : Video;
  const switchCamera = t(call?.alternativeCamera === "environment" ? "switchRear" : "switchFront");
  const SoundIcon = call?.soundMuted ? VolumeX : Volume2;
  const sound = t(call?.soundMuted ? "unmuteSpeaker" : "speaker");
  const iconButton = "size-11 rounded-lg bg-card shadow-none disabled:opacity-80 @[600px]:size-12";

  return (
    <div data-enter className="flex flex-wrap items-center justify-center gap-2 @[600px]:gap-3">
      {mode !== "text" && (
        <div className="flex flex-wrap justify-center gap-1 @[330px]:gap-2 @[600px]:gap-3 @[690px]:mr-2 @[690px]:border-r @[690px]:pr-4">
          <AudioDeviceMenu kind="audioinput" choice={call?.microphone}>
            <Button size="icon" variant="outline"
              className={cn(iconButton, (unavailable || muted) && "text-destructive", unavailable && "flex-col gap-0")}
              disabled={!call?.toggleMicrophone} onClick={call?.toggleMicrophone} aria-label={mic} title={mic}>
              <MicIcon aria-hidden className="size-[19px]" />
              {unavailable && <span className="text-[11px] leading-3">{t("retryMicShort")}</span>}
            </Button>
          </AudioDeviceMenu>
          {mode === "video" && (
            <Button size="icon" variant="outline"
              className={cn(iconButton, (missingCamera || cameraOff) && "text-destructive", missingCamera && "flex-col gap-0")}
              disabled={!call?.toggleCamera} onClick={call?.toggleCamera} aria-label={camera} title={camera}>
              <CameraIcon aria-hidden className="size-[19px]" />
              {missingCamera && <span className="text-[11px] leading-3">{t("retryMicShort")}</span>}
            </Button>
          )}
          {call?.alternativeCamera && (
            <Button size="icon" variant="outline" className={iconButton}
              onClick={call.switchCamera} aria-label={switchCamera} title={switchCamera}>
              <SwitchCamera aria-hidden className="size-[19px]" />
            </Button>
          )}
          <AudioDeviceMenu kind="audiooutput" choice={call?.speaker}>
            <Button size="icon" variant="outline" className={cn(iconButton, call?.soundMuted && "text-destructive")}
              disabled={!call?.toggleSound} onClick={call?.toggleSound} aria-label={sound} title={sound}>
              <SoundIcon aria-hidden className="size-[19px]" />
            </Button>
          </AudioDeviceMenu>
          {toggleChat && <Button size="icon" variant="outline" onClick={toggleChat} aria-expanded={open}
            className={cn(iconButton, "relative", open && "border-selected-border bg-accent text-primary dark:border-selected-border dark:bg-accent")}
            aria-label={toggle} title={toggle}>
            <MessageSquareMore aria-hidden className="size-[19px]" />
            {!open && unread > 0 && (
              <span aria-hidden className="absolute -top-1.5 -right-1.5 min-w-5 rounded-full bg-primary px-1 text-xs leading-5 font-semibold text-primary-foreground tabular-nums">
                {unread}
              </span>
            )}
          </Button>}
        </div>
      )}
      <div className="flex gap-2 @[600px]:gap-3 [&>button]:rounded-lg">
        <Button variant="ghost" aria-label={search("leave")} disabled={!leave} onClick={leave}
          className="h-11 bg-destructive/10 text-destructive hover:bg-destructive/20 hover:text-destructive @[600px]:h-12 @[600px]:has-[>svg]:px-5">
          <EndIcon aria-hidden className={cn("size-[19px]", mode !== "text" && "rotate-[135deg] fill-current")} />
          {search("leave")}
        </Button>
        {toggleChat && <Button disabled={!next} onClick={next} className="h-11 min-w-28 gap-2 font-semibold @[600px]:h-12 @[600px]:min-w-32 @[600px]:gap-3">
          {search("next")} <SkipForward aria-hidden className="size-[19px]" />
        </Button>}
      </div>
    </div>
  );
}

const compactScreen = "(width < 761px), (pointer: coarse) and (height < 550px)";

function watchLayout(onChange: () => void) {
  const query = window.matchMedia(compactScreen);
  query.addEventListener("change", onChange);
  return () => query.removeEventListener("change", onChange);
}

export function ConversationPreview({
  mode, partner, globeReady, demo, actionError, report, reportControls, next, leave, socket, scope, reconnecting = false,
}: PreviewProps) {
  const t = useTranslations("conversation");
  const search = useTranslations("home.search");
  const locale = useLocale();
  const reports = useTranslations("reports");
  const text = mode === "text";
  const compact = useSyncExternalStore(watchLayout, () => window.matchMedia(compactScreen).matches, () => true);
  const [chatChoice, setChatChoice] = useState<boolean>();
  const open = text || (chatChoice ?? !compact);
  const { room, waiting } = useConversationEntrance(globeReady);
  useConversationViewport(room);
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => heading.current?.focus({ preventScroll: true }), []);

  const place = [partner.city, countryName(partner.country, locale)].filter(Boolean).join(", ");
  const samples = demo || !!partner.simulated;
  const chat = useChat(socket, scope, !reconnecting);
  const markRead = open && !waiting ? chat.markRead : undefined;
  const call = useCall(socket, !samples && !text ? scope : undefined, mode === "video", reconnecting);
  const messages: Message[] = samples ? [
    { id: "1", from: "partner", text: t("example.hello"), time: "19:42" },
    { id: "2", from: "self", text: t("example.reply"), time: "19:42" },
    { id: "3", from: "partner", text: t("example.beach"), time: "19:43" },
    { id: "4", from: "self", text: t("example.sunset"), time: "19:43" },
    { id: "5", from: "self", text: t("example.question"), time: "19:44" },
    { id: "6", from: "partner", text: t("example.spot"), time: "19:44" },
  ] : chat.messages;

  return (
    <section ref={room} aria-label={t("label")}
      className={cn(
        "group/room absolute inset-0 flex flex-col overflow-hidden bg-background [--gap:clamp(10px,1.5vw,24px)]",
        "px-(--gap) pt-[env(safe-area-inset-top)] pb-[max(var(--gap),env(safe-area-inset-bottom))] data-keyboard:pb-0 sm:px-[clamp(16px,2.1vw,36px)]",
        waiting && "motion-safe:[clip-path:inset(50%)]",
        text && "[background:var(--sky)]",
      )}>
      <PreviewHeader mode={mode} demo={demo} partner={partner} leave={leave} report={scope ? report : undefined} />
      {reportControls && !text && createPortal(
        <div className="grid gap-2">
          <p className="text-sm font-medium">{reports("continuing")}</p>
          <CallControls call={call} mode={mode} open={open} unread={0} leave={leave} />
        </div>, reportControls,
      )}
      <h3 ref={heading} tabIndex={-1} aria-live="polite"
        className={reconnecting ? "mb-2 text-center text-sm font-semibold text-primary" : "sr-only"}>
        {search(reconnecting ? "reconnecting" : "matched")}
      </h3>
      <div className={cn(
        "grid min-h-0 flex-1 grid-cols-1",
        text ? "w-full max-w-[860px] grid-rows-[minmax(0,1fr)_auto] self-center" : [
          "min-[560px]:grid-rows-[minmax(0,1fr)_auto] [--chat-width:clamp(280px,37vw,340px)] lg:[--chat-width:clamp(340px,29vw,460px)]",
          "motion-safe:transition-[grid-template-columns,grid-template-rows,column-gap] motion-safe:duration-300 motion-safe:ease-[cubic-bezier(.22,.8,.25,1)]",
          open
            ? "grid-rows-[minmax(0,1fr)_minmax(0,0.92fr)_auto] max-[560px]:group-data-keyboard/room:grid-rows-[minmax(0,0.5fr)_minmax(0,1fr)] min-[560px]:grid-cols-[minmax(0,1fr)_var(--chat-width)] min-[560px]:gap-x-(--gap)"
            : "grid-rows-[minmax(0,1fr)_minmax(0,0fr)_auto] min-[560px]:grid-cols-[minmax(0,1fr)_0px] gap-x-0",
        ],
      )}>
        {text ? <ChatPanel editable={!!scope} loading={chat.loading} retryHistory={chat.retryHistory} markRead={markRead} send={chat.send} open={chat.open} messages={messages} place={place} /> : (
          <>
            <CallStage call={call} mode={mode} place={place} samples={samples} reconnecting={reconnecting} />
            <div inert={!open} aria-hidden={!open} className={cn(
              "grid min-h-0 min-w-0 grid-rows-1 overflow-hidden max-[560px]:[&>section]:mt-(--gap) min-[560px]:grid-cols-[var(--chat-width)] min-[800px]:row-span-2 min-[560px]:col-start-2 min-[560px]:row-start-1",
              "motion-safe:transition-[opacity,translate] motion-safe:duration-200 motion-safe:ease-out",
              !open && "translate-y-4 opacity-0 min-[560px]:translate-x-5 min-[560px]:translate-y-0",
            )} onFocus={event => {
              // A tablet keyboard can make the viewport as short as a landscape phone.
              if (event.target instanceof HTMLTextAreaElement) setChatChoice(true);
            }}>
              <ChatPanel editable={!!scope} loading={chat.loading} retryHistory={chat.retryHistory} markRead={markRead} send={chat.send} open={chat.open} visible={open} messages={messages} />
            </div>
          </>
        )}
        <div className="@container mt-(--gap) group-data-keyboard/room:hidden max-[800px]:col-span-full">
          {call && (
            <div role="status" className="flex flex-wrap justify-center gap-x-3 text-center text-xs text-muted-foreground [&>span]:pb-2">
              {call.phase === "recording" && call.microphoneState === "pending" && <span>{t("micPending")}</span>}
              {call.phase === "recording" && call.remoteMicrophoneState === "pending" && <span>{t("remoteMicPending")}</span>}
              {call.microphone?.failed && <span className="text-destructive">{t("microphoneSwitchFailed")}</span>}
              {call.speaker?.failed && <span className="text-destructive">{t("speakerSwitchFailed")}</span>}
              {call.microphoneState === "muted" && <span>{t("micMuted")}</span>}
              {call.remoteMicrophoneState === "muted" && <span>{t("remoteMicMuted")}</span>}
              {call.microphoneState === "unavailable" && <span>{t("micUnavailable")}</span>}
              {call.remoteMicrophoneState === "unavailable" && <span>{t("remoteMicUnavailable")}</span>}
              {call.cameraState === "unavailable" && <span>{t("cameraUnavailable")}</span>}
              {call.phase === "recording" && !call.localVideo && call.cameraState === "pending" && <span>{t("cameraPending")}</span>}
              {call.cameraState === "off" && <span>{t("cameraOff")}</span>}
            </div>
          )}
          <CallControls call={call} unread={chat.unread} mode={mode} open={open} toggleChat={() => setChatChoice(!open)} next={next} leave={leave} />
        </div>
      </div>
      {actionError && <p role="alert" className="pt-2 text-center text-sm text-destructive">{actionError}</p>}
    </section>
  );
}
