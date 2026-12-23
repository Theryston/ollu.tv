"use client";

import { clearAdminQueue, queue } from "./queries";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useLocale, useTranslations } from "next-intl";
import { useEffect } from "react";
import { Button } from "@/components/ui/button";
import { ApiError } from "@/lib/api";

export function ReportQueue() {
  const cache = useQueryClient();
  const t = useTranslations("admin");
  const reasons = useTranslations("reports.reasons");
  const format = new Intl.DateTimeFormat(useLocale(), { dateStyle: "medium", timeStyle: "medium" });
  const { data, error, refetch, isFetching, dataUpdatedAt } = useQuery(queue);

  useEffect(() => {
    if (error instanceof ApiError && [401, 403].includes(error.status)) {
      clearAdminQueue(cache);
      window.location.reload();
    }
  }, [cache, error]);

  useEffect(() => {
    if (!dataUpdatedAt) return;
    // Never poll in the background. An unattended dashboard must expire.
    const timer = window.setTimeout(() => window.location.reload(), 30 * 60_000);
    return () => window.clearTimeout(timer);
  }, [dataUpdatedAt]);

  return (
    <div className="space-y-4">
      <Button variant="outline" className="h-11" disabled={isFetching} onClick={() => void refetch()}>
        {t(isFetching ? "pending" : "refresh")}
      </Button>
      {error ? (
        <p role="alert" className="text-destructive">{t("failure")}</p>
      ) : data?.length === 0 ? (
        <p role="status" className="rounded-lg border bg-card p-8 text-center text-muted-foreground">{t("empty")}</p>
      ) : data?.map((report) => (
        <article key={report.id} className="space-y-4 rounded-lg border bg-card p-4 sm:p-6">
          <header className="flex flex-wrap items-baseline justify-between gap-2">
            <h2 className="text-lg font-semibold">{reasons(report.reason)}</h2>
            <time className="text-sm text-muted-foreground" dateTime={new Date(report.submittedAt).toISOString()}>
              {format.format(report.submittedAt)}
            </time>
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
          <dl className="grid gap-4 border-t pt-4 sm:grid-cols-3">
            {([["conversation", report.conversationId], ["reporter", report.reporterId], ["reported", report.reportedId]] as const)
              .map(([role, id]) => (
                <div key={role} className="min-w-0">
                  <dt className="text-sm font-medium text-muted-foreground">{t(role)}</dt>
                  <dd className="mt-1 font-mono text-xs wrap-anywhere">{id}</dd>
                </div>
              ))}
          </dl>
        </article>
      ))}
    </div>
  );
}
