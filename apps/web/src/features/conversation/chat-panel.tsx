import { chatTextSchema, type ChatMessage } from "@ollu/contracts";
import { Check, CheckCheck, ImagePlus, MessageSquareMore, SendHorizontal, Smile } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { useState } from "react";
import { Textarea } from "@/components/ui/textarea";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

export type Message = ChatMessage | {
  id: string;
  from: "self" | "partner";
  text: string;
  time: string;
};

type ChatProps = {
  messages: readonly Message[];
  place?: string;
  send?: (text: string) => boolean;
};

function Composer({ send }: Pick<ChatProps, "send">) {
  const [draft, setDraft] = useState("");
  const ready = !!send && chatTextSchema.safeParse(draft).success;
  const t = useTranslations("conversation");
  return (
    <form onSubmit={(event) => {
      event.preventDefault();
      if (ready && send(draft)) setDraft("");
    }} className="mx-2 mb-2 flex items-center gap-1 rounded-lg border border-input/65 bg-background p-1 text-muted-foreground lg:mx-4 lg:mb-4 lg:p-1.5 [&_button:disabled]:opacity-85">
      <Button size="icon" variant="ghost" disabled aria-label={t("attach")}><ImagePlus aria-hidden className="size-[19px]" /></Button>
      <Textarea rows={1} className="max-h-24 min-h-10 w-0 min-w-0 flex-1 resize-none border-0 px-1 text-foreground shadow-none dark:bg-transparent"
        disabled={!send} value={draft} onChange={(event) => setDraft(event.target.value)}
        aria-label={t("message")} placeholder={t("message")} />
      <Button size="icon" variant="ghost" disabled aria-label={t("emoji")}><Smile aria-hidden className="size-[19px]" /></Button>
      <Button size="icon" type="submit" disabled={!ready} aria-label={t("send")}><SendHorizontal aria-hidden className="size-[19px]" /></Button>
    </form>
  );
}

function MessageList({ messages }: Pick<ChatProps, "messages">) {
  const t = useTranslations("conversation");
  const clock = new Intl.DateTimeFormat(useLocale(), { timeStyle: "short" });
  const you = useTranslations("home.origins");
  return (
    <ol className="grid gap-2.5 lg:gap-3">
      {messages.map((message) => {
        const { id, from, text } = message;
        return (
        <li key={id} className={cn(
          "w-fit max-w-[85%] rounded-2xl px-3.5 py-2.5 text-[15px] leading-snug wrap-anywhere lg:max-w-[min(84%,380px)]",
          from === "self" ? "justify-self-end rounded-br-sm bg-primary text-primary-foreground" :
            "rounded-bl-sm bg-muted text-foreground",
        )}>
          <span className="sr-only">{from === "self" ? you("you") : t("partner")} </span>
          <span className="whitespace-pre-wrap">{text}</span>
          <span className="float-right mt-1.5 ml-2.5 flex items-center gap-1 text-[11px] leading-[14px] tabular-nums opacity-80">
            {"time" in message ? <time>{message.time}</time> :
              <time dateTime={message.createdAt}>{clock.format(new Date(message.createdAt))}</time>}
            {from === "self" && ("time" in message ? <CheckCheck aria-hidden size={14} /> : <Check aria-hidden size={14} />)}
          </span>
        </li>
        );
      })}
    </ol>
  );
}

function ConversationStart() {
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
    </div>
  );
}

export function ChatPanel({ messages, place, send }: ChatProps) {
  const t = useTranslations("conversation");
  const empty = messages.length === 0;

  return (
    <section className="grid min-h-0 min-w-0 grid-cols-1 grid-rows-[auto_minmax(0,1fr)_auto] rounded-xl border border-border bg-card" aria-label={t("chat")}>
      <header className="flex min-h-11 items-center gap-2 border-b border-divider pr-2 pl-4 lg:min-h-15 lg:pr-3 lg:pl-5">
        <MessageSquareMore aria-hidden size={19} className="text-primary" />
        <h4 className="text-base font-semibold tracking-tight">{t("chat")}</h4>
        {place && <span className="mr-2 ml-auto truncate text-sm font-medium text-muted-foreground" title={place}>{place}</span>}
      </header>
      <div className="flex flex-col-reverse overflow-y-auto overscroll-contain px-3 outline-offset-[-3px] outline-ring [container-type:size] focus-visible:outline-2 lg:px-5" tabIndex={empty ? undefined : 0}>
        <div className={cn("flex min-h-full shrink-0 flex-col", empty ? "py-1" : "py-3 lg:py-5")}>
          {(empty || place) && <ConversationStart />}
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
      <Composer send={send} />
    </section>
  );
}
