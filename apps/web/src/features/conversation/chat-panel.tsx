import type { ChatMessage } from "@ollu/contracts";
import { Check, CheckCheck, MessageSquareMore } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { useEffect, useRef } from "react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { AttachmentViewer } from "./attachment-viewer";
import type { OpenMedia } from "./attachments";
import { Composer } from "./composer";
import type { SendChat, Unsent } from "./use-chat";

export type Message = ChatMessage | Unsent | {
  id: string;
  from: "self" | "partner";
  text: string;
  time: string;
};

type ChatProps = {
  messages: readonly Message[];
  loading?: boolean;
  retryHistory?: () => void;
  place?: string;
  send?: SendChat;
  open?: OpenMedia;
  visible?: boolean;
  markRead?: (ids: string[]) => void;
};

function MessageList({ messages, send, open, visible, markRead }: ChatProps) {
  const list = useRef<HTMLOListElement>(null);
  useEffect(() => {
    const element = list.current;
    if (!markRead || !element) return;
    const observer = new IntersectionObserver((entries) => {
      if (document.visibilityState !== "visible" || !document.hasFocus() || element.closest("[inert], [aria-hidden=true]")) return;
      if (element.querySelector("[data-video-expanded]")) return;
      const ids = entries.flatMap(({ target, isIntersecting, intersectionRect }) => {
        const id = target.getAttribute("data-unread");
        return id && isIntersecting && intersectionRect.width && intersectionRect.height ? [id] : [];
      });
      if (ids.length) markRead(ids);
    }, { threshold: Number.EPSILON });
    function observe() {
      observer.disconnect();
      element?.querySelectorAll("[data-unread]").forEach((message) => observer.observe(message));
    }
    // A dialog or attachment viewer can hide the chat without moving any message.
    const visibility = new MutationObserver(observe);
    visibility.observe(element, { childList: true, subtree: true, attributeFilter: ["data-unread", "data-video-expanded"] });
    for (let parent = element.parentElement; parent; parent = parent.parentElement) {
      visibility.observe(parent, { attributeFilter: ["aria-hidden", "inert"] });
    }
    observe();
    window.addEventListener("focus", observe);
    document.addEventListener("visibilitychange", observe);
    return () => {
      visibility.disconnect();
      observer.disconnect();
      window.removeEventListener("focus", observe);
      document.removeEventListener("visibilitychange", observe);
    };
  }, [markRead]);
  const t = useTranslations("conversation");
  const clock = new Intl.DateTimeFormat(useLocale(), { timeStyle: "short" });
  const you = useTranslations("home.origins");
  return (
    <ol ref={list} aria-live="polite" className="grid grid-cols-1 gap-2.5 lg:gap-3">
      {messages.map((message) => {
        const { id, from, text } = message;
        const attachment = "attachment" in message ? message.attachment : undefined;
        const media = attachment && (!attachment.viewOnce || (from === "partner" && !attachment.opened));
        const unread = from === "partner" && "receipt" in message && message.receipt !== "read";
        return (
          <li key={id} data-unread={unread ? id : undefined} className={cn(
            "w-fit max-w-[85%] rounded-2xl px-3.5 py-2.5 text-[15px] leading-snug wrap-anywhere lg:max-w-[min(84%,380px)]",
            from === "self" ? "justify-self-end rounded-br-sm bg-primary text-primary-foreground" :
              "rounded-bl-sm bg-muted text-foreground",
            media && "px-1.5 pt-1.5 pb-2",
            "state" in message && message.state === "failed" && "border border-destructive bg-card text-foreground",
          )}>
            <span className="sr-only">{from === "self" ? you("you") : t("partner")} </span>
            {attachment && (
              <AttachmentViewer key={open ? "active" : "offline"} id={id} sent={from === "self"}
                attachment={attachment} open={visible || attachment.viewOnce ? open : undefined} />
            )}
            <span className={cn("whitespace-pre-wrap", media && text && "block px-1.5")}>{text}</span>
            {"state" in message ? (
              message.state === "pending" ? (
                message.media ? (
                  <div role="status" className="grid gap-1 text-sm">
                    {t("uploading", { percent: message.progress ?? 0 })}
                    <progress value={message.progress ?? 0} max={100} aria-label={t(message.media.file.type.startsWith("video/") ? "video" : "photo")} className="max-w-36" />
                  </div>
                ) : <span className="ml-2 text-xs">{t("sending")}</span>
              ) : (
                <div className="mt-1 flex flex-wrap items-center gap-1 text-sm text-destructive">
                  <span>{t(message.invalid ?? "sendFailed")}</span>
                  {!message.invalid && (
                    <Button variant="link" className="min-h-11 px-1" disabled={!send} onClick={() => send?.(text, id, message.media, message.recover)}>
                      {t("retrySend")}
                    </Button>
                  )}
                </div>
              )
            ) : (
              <span className={cn("float-right mt-1.5 ml-2.5 flex items-center gap-1 text-[11px] leading-[14px] tabular-nums",
                media && "mr-1.5")}>
                {"time" in message ? <time>{message.time}</time> :
                  <time dateTime={message.createdAt}>{clock.format(new Date(message.createdAt))}</time>}
                {from === "self" && ("time" in message ? <CheckCheck aria-hidden size={14} /> : (
                  <span role="img" aria-label={t(message.receipt)} title={t(message.receipt)}
                    className={cn("rounded-full p-0.5", message.receipt === "read"
                      ? "bg-primary-foreground text-primary" : "opacity-80")}>
                    {message.receipt === "saved" ? <Check aria-hidden size={14} /> : <CheckCheck aria-hidden size={14} />}
                  </span>
                ))}
              </span>
            )}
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

export function ChatPanel({ editable, messages, place, send, open, visible = true, markRead, loading, retryHistory }: ChatProps & { editable: boolean }) {
  const t = useTranslations("conversation");
  const empty = messages.length === 0;

  return (
    <section className="grid min-h-0 min-w-0 grid-cols-1 grid-rows-[auto_minmax(0,1fr)_auto] rounded-xl border border-border bg-card" aria-label={t("chat")}>
      <header className="flex min-h-11 items-center gap-2 [@media(max-height:400px)]:min-h-8 border-b border-divider pr-2 pl-4 lg:min-h-15 lg:pr-3 lg:pl-5">
        <MessageSquareMore aria-hidden size={19} className="text-primary" />
        <h4 className="text-base font-semibold tracking-tight">{t("chat")}</h4>
        {place && <span className="mr-2 ml-auto truncate text-sm font-medium text-muted-foreground" title={place}>{place}</span>}
      </header>
      <div data-chat-history className="flex flex-col-reverse overflow-y-auto overscroll-contain px-3 outline-offset-[-3px] outline-ring [container-type:size] focus-visible:outline-2 lg:px-5" tabIndex={empty ? undefined : 0}>
        <div className={cn("flex min-h-full shrink-0 flex-col", empty ? "py-1" : "py-3 lg:py-5 [@media(max-height:400px)]:py-1")}>
          {(empty || place) && !loading && !retryHistory && <ConversationStart />}
          {!empty && (
            <div className="mt-auto">
              <p className="mb-5 flex items-center gap-3 text-center text-xs font-medium text-muted-foreground before:h-px before:flex-1 before:bg-divider after:h-px after:flex-1 after:bg-divider">
                {t("today")}
              </p>
              <MessageList markRead={markRead} messages={messages} send={send} open={open} visible={visible} />
            </div>
          )}
          {loading && <p role="status" className="my-auto py-2 text-center text-sm text-muted-foreground">{t("loadingHistory")}</p>}
          {retryHistory && (
            <div role="alert" className="my-auto grid justify-items-center pt-1 text-center text-sm">
              {t("historyFailed")}
              <Button variant="link" className="min-h-11" onClick={retryHistory}>{t("retryHistory")}</Button>
            </div>
          )}
        </div>
      </div>
      <Composer editable={editable} send={send} />
    </section>
  );
}
