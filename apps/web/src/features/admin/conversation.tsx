"use client";

import type { AdminHistory } from "@ollu/contracts";
import { useQuery } from "@tanstack/react-query";
import { ArrowUpRight, ShieldCheck } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";
import { countryName } from "@/features/presence/location-name";
import { Link } from "@/i18n/navigation";
import { history } from "./directory-queries";
import { Media } from "./review-media";
import { visitorUrl } from "./routes";
import { Heading, Timestamp } from "./shared";

function Messages({ data }: { data: AdminHistory }) {
  const t = useTranslations("admin");
  const chat = useTranslations("conversation");
  return (
    <section className="min-w-0 rounded-xl border bg-card">
      <h2 className="border-b border-divider p-4 font-semibold">{t("messages")} · {data.messages.length}</h2>
      {!data.messages.length && <p className="p-4 text-muted-foreground">{t("noMessages")}</p>}
      <ol className="max-h-[68vh] space-y-4 overflow-auto p-3 sm:p-5">
        {data.messages.map(({ id, senderId, createdAt, text, attachment }) => {
          const first = senderId === data.firstGuestId;
          return (
            <li key={id} className={`w-fit max-w-full space-y-2 rounded-xl p-3 wrap-anywhere sm:max-w-[88%] ${first ? "bg-accent" : "ml-auto bg-muted"}`}>
              <div className="flex flex-wrap items-center gap-x-3 text-sm">
                <strong>{t(first ? "first" : "second")}</strong>
                <Timestamp value={createdAt} />
              </div>
              {attachment && (
                <>
                  {attachment.viewOnce && <p className="text-sm font-medium">{chat("viewOnce")} · {t(attachment.opened ? "opened" : "unopened")}</p>}
                  <Media conversation={data.id} id={id} kind="attachments" label={chat(attachment.type.startsWith("video/") ? "video" : "photo")} />
                </>
              )}
              {text && <p className="whitespace-pre-wrap" dir="auto">{text}</p>}
            </li>
          );
        })}
      </ol>
    </section>
  );
}

export function Conversation({ id }: { id: string }) {
  const query = useQuery(history(id));
  const data = query.data;
  const t = useTranslations("admin");
  const mode = useTranslations("home.modes");
  const locale = useLocale();
  return (
    <>
      <Heading detail query={query} title={t("conversation")} />
      {data && query.isSuccess && (
        <>
          <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
            <span className="font-semibold">{mode(data.mode)}</span>
            <Timestamp value={data.startedAt} />–{data.endedAt ? <Timestamp value={data.endedAt} /> : t("ongoing")}
            <span className="font-mono text-xs text-muted-foreground wrap-anywhere sm:ml-auto">{id}</span>
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            {([["first", data.firstGuestId, data.firstLocation], ["second", data.secondGuestId, data.secondLocation]] as const)
              .map(([key, guest, location]) => (
                <Button asChild key={guest} variant="outline" className="grid h-auto min-w-0 grid-cols-[1fr_auto] justify-items-start bg-card py-3 text-left whitespace-normal">
                  <Link prefetch={false} href={visitorUrl(guest)}>
                    <span className="wrap-anywhere">{t(key)}{location && " · " + [location.city, countryName(location.country, locale)].filter(Boolean).join(", ")}</span>
                    <ArrowUpRight aria-hidden className="text-primary" />
                    <span className="col-span-full font-mono text-xs text-muted-foreground wrap-anywhere">{guest}</span>
                  </Link>
                </Button>
              ))}
          </div>
          <div className="grid items-start gap-5 lg:grid-cols-[1.6fr_1fr]">
            <Messages data={data} />
            <aside className="min-w-0 space-y-5">
              {data.mode !== "text" && (
                <section className="space-y-3 rounded-xl border bg-card p-4">
                  <h2 className="font-semibold">{t("recordings")}</h2>
                  {!data.recordings.length && <p className="text-sm text-muted-foreground">{t("noRecordings")}</p>}
                  {data.recordings.map((item, index) => (
                    <div key={item.id} className="space-y-2 border-t border-divider pt-3">
                      <p className="text-sm">{index + 1} · {t(item.status === "active" ? "recordingActive" : item.status)}</p>
                      {item.available && <Media conversation={id} kind="recordings" id={item.id} label={t("play")} audio={data.mode === "voice"} />}
                    </div>
                  ))}
                </section>
              )}
              <section className="space-y-3 rounded-xl border bg-card p-4">
                <h2 className="flex items-center gap-2 font-semibold"><ShieldCheck aria-hidden className="size-5 text-primary" />{t("log")}</h2>
                <p className="text-sm text-muted-foreground">{t("audit")}</p>
                <ol className="max-h-64 divide-y divide-divider overflow-auto">
                  {data.reviews.map((entry, index) => (
                    <li key={index} className="space-y-1 py-3">
                      <div className="flex flex-wrap justify-between gap-1 text-sm font-medium">{t(entry.kind)}<Timestamp value={entry.createdAt} /></div>
                      <p className="font-mono text-xs text-muted-foreground wrap-anywhere">{entry.accountId}</p>
                    </li>
                  ))}
                </ol>
              </section>
            </aside>
          </div>
        </>
      )}
    </>
  );
}
