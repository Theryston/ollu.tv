"use client";

import { useQuery } from "@tanstack/react-query";
import { Ban, ChevronRight, MessageSquare, Mic, Video } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";
import { countryName } from "@/features/presence/location-name";
import { Link } from "@/i18n/navigation";
import { visitor } from "./directory-queries";
import { Reports } from "./report-queue";
import { conversationUrl, visitorUrl } from "./routes";
import { Heading, Timestamp } from "./shared";
import { Status } from "./visitor-status";

export function Profile({ id }: { id: string }) {
  const t = useTranslations("admin");
  const modes = useTranslations("home.modes");
  const locale = useLocale();
  const query = useQuery(visitor(id));
  const guest = query.data;
  return (
    <>
      <Heading detail title={t("visitor")} query={query} />
      {guest && query.isSuccess && (
        <>
          <section className="rounded-xl border bg-card p-4 sm:p-6">
            <div className="flex flex-wrap items-center gap-3 border-b border-divider pb-4">
              <span className="font-mono text-sm wrap-anywhere">{id}</span>
              <Status guest={guest} />
              <Button asChild variant="outline" className="h-11 sm:ml-auto">
                <Link prefetch={false} href={visitorUrl(id) + "/bans"}><Ban aria-hidden />{t("manageBans")}</Link>
              </Button>
              {guest.banned && (guest.bannedUntil ? <span>{t("until")} <Timestamp value={guest.bannedUntil} /></span> : t("indefinite"))}
            </div>
            <dl className="mt-4 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
              {([
                ["joined", <Timestamp key="joined" value={guest.createdAt} />],
                ["age", guest.ageConfirmedAt ? <Timestamp key="age" value={guest.ageConfirmedAt} /> : t("unconfirmed")],
                ["received", guest.reportsReceived], ["sent", guest.reportsSent],
              ] as const).map(([key, value]) => <div key={key}>
                <dt className="mb-1 text-sm font-medium">{t(key)}</dt><dd>{value}</dd>
              </div>)}
            </dl>
          </section>
          <section className="space-y-3">
            <h2 className="text-xl font-semibold">{t("conversations")} · {guest.conversations}</h2>
            <p className="text-sm text-muted-foreground">{t("audit")}</p>
            {!guest.history.length && <p>{t("noHistory")}</p>}
            {!!guest.history.length && <ul className="divide-y divide-divider overflow-hidden rounded-xl border bg-card">
              {guest.history.map((row) => {
                const partner = id === row.firstGuestId ? row.secondLocation : row.firstLocation;
                const Icon = { text: MessageSquare, voice: Mic, video: Video }[row.mode];
                return (
                  <li key={row.id}>
                    <Link prefetch={false} href={conversationUrl(row.id)}
                      className="flex w-full cursor-pointer items-center gap-3 p-4 text-left hover:bg-accent focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring sm:px-6">
                      <Icon className="size-5 shrink-0 text-primary" aria-hidden />
                      <span className="flex flex-1 flex-wrap items-center justify-between gap-2">
                        <span className="grid gap-1 wrap-anywhere">
                          <span className="font-medium">{modes(row.mode)}{partner && " · " + [partner.city, countryName(partner.country, locale)].filter(Boolean).join(", ")}</span>
                          <Timestamp value={row.startedAt} />
                        </span>
                        <span className="text-sm font-medium text-primary">{t("reviewHistory")}</span>
                      </span>
                      <ChevronRight aria-hidden className="size-4 shrink-0 text-primary" />
                    </Link>
                  </li>
                );
              })}
            </ul>}
          </section>
          <section className="space-y-3">
            <h2 className="text-xl font-semibold">{t("reports")} · {guest.reports.length}</h2>
            <Reports visitor={id} reports={guest.reports} />
          </section>
        </>
      )}
    </>
  );
}
