"use client";

import { useQuery } from "@tanstack/react-query";
import { ArrowUpRight, Flag } from "lucide-react";
import { useTranslations } from "next-intl";
import { Link } from "@/i18n/navigation";
import { ReporterReview } from "./reporter-review";
import { queue } from "./queries";
import { conversationUrl, visitorUrl } from "./routes";
import { Heading, Timestamp } from "./shared";

export function ReportDetail({ id }: { id: string }) {
  const t = useTranslations("admin");
  const reasons = useTranslations("reports.reasons");
  const query = useQuery(queue);
  const report = query.isSuccess && query.data.find((row) => row.id === id);
  return (
    <>
      <Heading detail title={t("report")} query={query} />
      {query.isSuccess && !report && <p role="status">{t("missing")}</p>}
      {report && (
        <article className="space-y-5 rounded-xl border bg-card p-4 sm:p-6">
          <header className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="flex items-center gap-2 text-lg font-semibold"><Flag aria-hidden className="size-4 text-primary" />
              {reasons(report.reason)}
            </h2>
            <Timestamp value={report.submittedAt} />
          </header>
          {(report.possibleRepeatAbuse || report.possibleReporterOverlap) && (
            <div className="space-y-1 rounded-lg bg-muted p-3 text-sm">
              <ul className="list-disc space-y-1 pl-5 font-medium">
                {report.possibleRepeatAbuse && <li>{t("repeatAbuse")}</li>}
                {report.possibleReporterOverlap && <li>{t("reporterOverlap")}</li>}
              </ul>
              <p className="text-muted-foreground">{t("review")}</p>
            </div>
          )}
          {report.comment && <p dir="auto" className="whitespace-pre-wrap wrap-anywhere">{report.comment}</p>}
          <div className="grid gap-2 border-t border-divider pt-4 md:grid-cols-3">
            {([["reported", report.reportedId], ["reporter", report.reporterId], ["conversation", report.conversationId]] as const)
              .map(([role, reference]) => (
                <Link key={role} prefetch={false} href={role === "conversation" ? conversationUrl(reference) : visitorUrl(reference)}
                  className="grid min-w-0 grid-cols-[1fr_auto] gap-1 rounded-md bg-muted p-3 text-sm font-medium hover:bg-accent">
                  {t(role)}
                  <ArrowUpRight aria-hidden className="size-4 text-primary" />
                  <span className="col-span-full font-mono text-xs text-muted-foreground wrap-anywhere">{reference}</span>
                </Link>
              ))}
          </div>
          <p className="text-sm text-muted-foreground">{t("audit")}</p>
          <ReporterReview key={report.id} report={report} />
        </article>
      )}
    </>
  );
}
