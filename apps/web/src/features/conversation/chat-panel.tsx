import { CheckCheck, ImagePlus, MessageSquareMore, PanelRightClose, SendHorizontal, Smile } from "lucide-react";
import { useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

export type Message = {
  id: string;
  from: "self" | "partner";
  text: string;
  time: string;
};

type ChatProps = {
  messages: readonly Message[];
  place?: string;
  close?: () => void;
};

function Composer() {
  const t = useTranslations("conversation");
  return (
    <div className="mx-2 mb-2 flex items-center gap-1 rounded-lg border border-input/65 bg-background p-1 text-muted-foreground lg:mx-4 lg:mb-4 lg:p-1.5 [&_button:disabled]:opacity-85">
      <Button size="icon" variant="ghost" disabled aria-label={t("attach")}><ImagePlus aria-hidden className="size-[19px]" /></Button>
      <input className="w-0 min-w-0 flex-1 text-[13px] placeholder:text-muted-foreground md:text-sm lg:text-[15px]" disabled
        aria-label={t("message")} placeholder={t("message")} />
      <Button size="icon" variant="ghost" disabled aria-label={t("emoji")}><Smile aria-hidden className="size-[19px]" /></Button>
      <Button size="icon" disabled aria-label={t("send")}><SendHorizontal aria-hidden className="size-[19px]" /></Button>
    </div>
  );
}

function MessageList({ messages }: Pick<ChatProps, "messages">) {
  const t = useTranslations("conversation");
  const you = useTranslations("home.origins");
  return (
    <ol className="grid gap-2.5 lg:gap-3">
      {messages.map(({ id, from, text, time }) => (
        <li key={id} className={cn(
          "w-fit max-w-[85%] rounded-2xl px-3.5 py-2.5 text-[15px] leading-snug wrap-anywhere lg:max-w-[min(84%,380px)]",
          from === "self" ? "justify-self-end rounded-br-sm bg-primary text-primary-foreground" :
            "rounded-bl-sm bg-muted text-foreground",
        )}>
          <span className="sr-only">{from === "self" ? you("you") : t("partner")} </span>
          {text}
          <span className="float-right mt-1.5 ml-2.5 flex items-center gap-1 text-[11px] leading-[14px] tabular-nums opacity-80">
            <time>{time}</time>
            {from === "self" && <CheckCheck aria-hidden size={14} />}
          </span>
        </li>
      ))}
    </ol>
  );
}

function ConversationStart({ empty }: { empty: boolean }) {
  const t = useTranslations("home.search");
  return (
    <div className="my-auto grid justify-items-center gap-1.5 py-2 text-center">
      <svg aria-hidden className="max-h-[25cqh] text-primary" width="148" height="68" viewBox="0 0 148 68" fill="none" stroke="currentColor" strokeWidth="1.6">
        <path d="M11 40Q65 -6 137 41M20 50Q70 12 128 51M33 58Q73 32 115 59" opacity=".24" strokeDasharray="3 4"/>
        <path d="M48 14h25a9 9 0 0 1 9 9v11a9 9 0 0 1-9 9H56l-12 8v-9a9 9 0 0 1-5-8V23a9 9 0 0 1 9-9Z" fill="var(--accent)"/>
        <path d="M76 26h25a9 9 0 0 1 9 9v11a9 9 0 0 1-5 8v9l-12-8H76a9 9 0 0 1-9-9V35a9 9 0 0 1 9-9Z" fill="currentColor" />
        <path d="M81 40h.1m7.5 0h.1m7.5 0h.1" strokeWidth="4" strokeLinecap="round" stroke="var(--primary-foreground)" />
      </svg>
      <p className="text-lg font-semibold tracking-tight">{t("matched")}</p>
      {empty && <p className="max-w-72 text-sm text-muted-foreground">{t("limitation")}</p>}
    </div>
  );
}

export function ChatPanel({ messages, place, close }: ChatProps) {
  const t = useTranslations("conversation");
  const empty = messages.length === 0;

  return (
    <section className={cn("grid min-h-0 min-w-0 grid-cols-1 grid-rows-[auto_minmax(0,1fr)_auto] rounded-xl border border-border bg-card",
      close && "min-[560px]:col-start-2 min-[560px]:row-start-1 sm:row-span-2")} aria-label={t("chat")}>
      <header className="flex min-h-11 items-center gap-2 border-b border-divider pr-2 pl-4 lg:min-h-15 lg:pr-3 lg:pl-5">
        <MessageSquareMore aria-hidden size={19} className="text-primary" />
        <h4 className="text-base font-semibold tracking-tight">{t("chat")}</h4>
        {close && (
          <Button size="icon" variant="ghost" className="ml-auto size-11 text-muted-foreground"
            onClick={close} title={t("hide")} aria-label={t("hide")}>
            <PanelRightClose aria-hidden className="size-[18px]" />
          </Button>
        )}
        {place && <span className="mr-2 ml-auto truncate text-sm font-medium text-muted-foreground" title={place}>{place}</span>}
      </header>
      <div className="flex flex-col-reverse overflow-y-auto overscroll-contain px-3 outline-offset-[-3px] outline-ring [container-type:size] focus-visible:outline-2 lg:px-5" tabIndex={empty ? undefined : 0}>
        <div className={cn("flex min-h-full shrink-0 flex-col", empty ? "py-1" : "py-3 lg:py-5")}>
          {(empty || place) && <ConversationStart empty={empty} />}
          {!empty && (
            <div className="mt-auto">
              <p className="mb-5 flex items-center gap-3 text-center text-xs font-medium text-muted-foreground before:h-px before:flex-1 before:bg-divider after:h-px after:flex-1 after:bg-divider">
                {t("today")}
              </p>
              <MessageList messages={messages} />
            </div>
          )}
        </div>
      </div>
      <Composer />
    </section>
  );
}
