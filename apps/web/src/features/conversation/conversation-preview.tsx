import type { MatchPartner, Mode } from "@ollu/contracts";
import {
  Earth, Eye, Flag, LogOut, MessageSquareMore, Mic, Phone, SkipForward, Video, Volume2,
} from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { useEffect, useRef, useState, type Ref } from "react";
import { ThemeMenu } from "@/components/theme-menu";
import { Button } from "@/components/ui/button";
import { Wordmark } from "@/components/wordmark";
import { countryName } from "@/features/presence/location-name";
import { Link } from "@/i18n/navigation";
import { cn } from "@/lib/utils";
import { CallStage } from "./call-stage";
import { ChatPanel, type Message } from "./chat-panel";
import { useConversationEntrance } from "./use-conversation-entrance";

export type PreviewActions = {
  next: () => void;
  leave: () => void;
  failed: boolean;
  demo?: boolean;
};

type PreviewProps = PreviewActions & {
  mode: Mode;
  partner: MatchPartner;
  showGlobe: () => void;
  globeReady: boolean;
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

function PreviewHeader({ mode, demo, partner, showGlobe }: Pick<PreviewProps, "mode" | "demo" | "partner" | "showGlobe">) {
  const t = useTranslations("conversation");
  const home = useTranslations("home");
  const Icon = modes[mode];
  return (
    <header data-enter className="flex min-h-16 items-center justify-between min-[860px]:grid min-[860px]:min-h-[clamp(70px,9vh,86px)] min-[860px]:grid-cols-[1fr_auto_1fr]">
      <div className="flex items-center gap-4">
        <div className="max-[650px]:hidden"><Wordmark /></div>
        <span className="flex items-center gap-1.5 rounded-md border border-divider bg-muted px-2 py-1 text-xs font-medium text-muted-foreground max-[380px]:border-0 max-[380px]:bg-transparent max-[380px]:px-0"
          title={home("search.limitation")}>
          <Eye aria-hidden size={15} className="max-[380px]:hidden" />
          {partner.simulated ? home("search.simulated") : t("preview")}
        </span>
      </div>
      {demo ? <PreviewModes mode={mode} /> : (
        <div className="flex items-center gap-2 text-sm font-semibold max-[550px]:hidden">
          <Icon size={18} aria-hidden className="text-primary" /> {home(`modes.${mode}`)}
        </div>
      )}
      <div className="flex items-center justify-end text-muted-foreground">
        <Button variant="ghost" size="icon" className="size-11" onClick={showGlobe}
          title={t("viewGlobe")} aria-label={t("viewGlobe")}>
          <Earth aria-hidden className="size-[19px]" />
        </Button>
        <ThemeMenu />
        <Button variant="ghost" disabled className={cn("disabled:opacity-90 max-[860px]:size-11 min-[860px]:ml-2 min-[860px]:border", demo && "max-[380px]:hidden")} aria-label={t("report")}>
          <Flag aria-hidden className="size-[17px]" /><span className="max-[860px]:hidden">{t("report")}</span>
        </Button>
      </div>
    </header>
  );
}

type DockProps = Pick<PreviewProps, "mode" | "next" | "leave"> & {
  open: boolean;
  toggleChat: () => void;
  toggleRef: Ref<HTMLButtonElement>;
};

function CallControls({ mode, open, toggleChat, toggleRef, next, leave }: DockProps) {
  const t = useTranslations("conversation");
  const search = useTranslations("home.search");
  const EndIcon = mode === "text" ? LogOut : Phone;
  const toggle = t(open ? "hide" : "show");
  const iconButton = "size-11 bg-card shadow-none disabled:opacity-80 @[550px]:size-12";

  return (
    <div data-enter className="flex items-center justify-center gap-2 @max-[450px]:flex-col @[550px]:gap-3 [&_button]:rounded-lg">
      {mode !== "text" && (
        <div className="flex gap-2 @[450px]:mr-2 @[450px]:border-r @[450px]:pr-4 @[550px]:gap-3">
          <Button size="icon" variant="outline" className={iconButton} disabled aria-label={t("mic")}>
            <Mic aria-hidden className="size-[19px]" />
          </Button>
          {mode === "video" && (
            <Button size="icon" variant="outline" className={iconButton} disabled aria-label={t("camera")}>
              <Video aria-hidden className="size-[19px]" />
            </Button>
          )}
          <Button size="icon" variant="outline" className={iconButton} disabled aria-label={t("speaker")}>
            <Volume2 aria-hidden className="size-[19px]" />
          </Button>
          <Button ref={toggleRef} size="icon" variant="outline" onClick={toggleChat} aria-expanded={open}
            className={cn(iconButton, open && "border-selected-border bg-accent text-primary dark:border-selected-border dark:bg-accent")}
            aria-label={toggle} title={toggle}>
            <MessageSquareMore aria-hidden className="size-[19px]" />
          </Button>
        </div>
      )}
      <div className="flex gap-2 @[550px]:gap-3">
        <Button variant="ghost" aria-label={search("leave")} onClick={leave}
          className="h-11 bg-destructive/10 text-destructive hover:bg-destructive/20 hover:text-destructive @[550px]:h-12 @[550px]:has-[>svg]:px-5">
          <EndIcon aria-hidden className={cn("size-[19px]", mode !== "text" && "rotate-[135deg] fill-current")} />
          {search("leave")}
        </Button>
        <Button onClick={next} className="h-11 min-w-28 gap-2 font-semibold @[550px]:h-12 @[550px]:min-w-32 @[550px]:gap-3">
          {search("next")} <SkipForward aria-hidden className="size-[19px]" />
        </Button>
      </div>
    </div>
  );
}

export function ConversationPreview({ mode, partner, globeReady, demo, showGlobe, failed, next, leave }: PreviewProps) {
  const t = useTranslations("conversation");
  const search = useTranslations("home.search");
  const locale = useLocale();
  const [open, setOpen] = useState(true);
  const { room, waiting } = useConversationEntrance(globeReady);
  const heading = useRef<HTMLHeadingElement>(null);
  const toggle = useRef<HTMLButtonElement>(null);
  useEffect(() => heading.current?.focus({ preventScroll: true }), []);

  const place = [partner.city, countryName(partner.country, locale)].filter(Boolean).join(", ");
  const samples = demo || !!partner.simulated;
  const messages: Message[] = samples ? [
    { id: "1", from: "partner", text: t("example.hello"), time: "19:42" },
    { id: "2", from: "self", text: t("example.reply"), time: "19:42" },
    { id: "3", from: "partner", text: t("example.beach"), time: "19:43" },
    { id: "4", from: "self", text: t("example.sunset"), time: "19:43" },
    { id: "5", from: "self", text: t("example.question"), time: "19:44" },
    { id: "6", from: "partner", text: t("example.spot"), time: "19:44" },
  ] : [];
  const text = mode === "text";

  function hideChat() {
    toggle.current?.focus({ preventScroll: true });
    setOpen(false);
  }

  return (
    <section ref={room} aria-label={t("preview")}
      className={cn(
        "absolute inset-0 flex flex-col overflow-hidden bg-background [--gap:clamp(10px,1.5vw,24px)]",
        "px-(--gap) pt-[env(safe-area-inset-top)] pb-[max(var(--gap),env(safe-area-inset-bottom))] sm:px-[clamp(16px,2.1vw,36px)]",
        waiting && "motion-safe:[clip-path:inset(50%)]",
        text && "[background:var(--sky)]",
      )}>
      <h3 ref={heading} tabIndex={-1} className="sr-only">{search("matched")}</h3>
      <PreviewHeader mode={mode} demo={demo} partner={partner} showGlobe={showGlobe} />
      <div className={cn(
        "grid min-h-0 flex-1 grid-cols-1 gap-(--gap)",
        text && "w-full max-w-[860px] self-center",
        text || !open ? "grid-rows-[minmax(0,1fr)_auto]" :
          "grid-rows-[minmax(0,1.08fr)_minmax(0,1fr)_auto] min-[560px]:grid-cols-[minmax(0,1fr)_clamp(280px,37vw,340px)] min-[560px]:grid-rows-[minmax(0,1fr)_auto] lg:grid-cols-[minmax(0,1fr)_clamp(340px,29vw,460px)]",
      )}>
        {!text && <CallStage mode={mode} place={place} samples={samples} />}
        {open && (
          <ChatPanel messages={messages} place={text ? place : undefined} close={text ? undefined : hideChat} />
        )}
        <div className="@container max-sm:col-span-full">
          <CallControls mode={mode} open={open} toggleRef={toggle} toggleChat={() => setOpen(!open)} next={next} leave={leave} />
        </div>
      </div>
      {failed && <p role="alert" className="pt-2 text-center text-sm text-destructive">{search("actionFailed")}</p>}
    </section>
  );
}
