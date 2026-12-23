"use client";

import type { AdminVisitorDetail, QueuedReport } from "@ollu/contracts";
import { useQuery } from "@tanstack/react-query";
import { ChevronRight, Flag } from "lucide-react";
import { useSearchParams } from "next/navigation";
import { useTranslations } from "next-intl";
import { Link, usePathname, useRouter } from "@/i18n/navigation";
import { queue } from "./queries";
import { Heading, Pagination, Timestamp } from "./shared";

export function ReportQueue() {
  const query = useQuery(queue);
  const t = useTranslations("admin");
  return (
    <>
      <Heading title={t("reports")} query={query} />
      {query.isSuccess && <Reports reports={query.data} />}
    </>
  );
}

const pageSize = 15;

export function Reports({ reports, visitor }: {
  reports: (AdminVisitorDetail["reports"][number] & Partial<QueuedReport>)[]; visitor?: string;
}) {
  const t = useTranslations("admin");
  const escalation = useTranslations("escalation");
  const reasons = useTranslations("reports.reasons");
  const router = useRouter();
  const pathname = usePathname();
  const requested = Number(useSearchParams().get("page"));
  const pages = Math.ceil(reports.length / pageSize);
  const page = Number.isInteger(requested) && requested >= 1 && requested <= pages ? requested : 1;

  if (!reports.length) return <p role="status" className="rounded-lg border bg-card p-6 text-center text-muted-foreground">{t("empty")}</p>;
  return (
    <section className="overflow-hidden rounded-xl border bg-card">
      <div className="divide-y divide-divider">
        {reports.slice((page - 1) * pageSize, page * pageSize).map((report) => (
          <article key={report.id}>
            <Link prefetch={false} href={`/admin/reports/${report.id}`}
              className="flex items-center gap-3 p-4 hover:bg-accent focus-visible:-outline-offset-2 sm:px-5">
              <Flag className="size-4 shrink-0 text-primary" aria-hidden />
              <div className="grid min-w-0 flex-1 items-center gap-1 md:grid-cols-[1.5fr_1fr_auto] md:gap-x-5">
                <div className="min-w-0">
                  <span className="font-medium">{reasons(report.reason)}</span>
                  {report.comment && <p dir="auto" className="truncate text-sm text-muted-foreground">{report.comment.slice(0, 100)}</p>}
                </div>
                <span className="text-sm text-muted-foreground">
                  {visitor === report.reporterId ? t("sent") : visitor ? t("received") : t("reported")}
                  <span className="ml-2 font-mono text-xs">…{(visitor === report.reportedId ? report.reporterId : report.reportedId).slice(-8)}</span>
                </span>
                <Timestamp value={report.submittedAt} />
                {report.eligibility === "review" && (
                  <span className="w-fit rounded-md bg-accent px-2 py-1 text-xs font-medium text-accent-foreground md:col-span-full">
                    {escalation("review")}
                  </span>
                )}
                {(report.possibleRepeatAbuse || report.possibleReporterOverlap) && (
                  <div className="flex flex-wrap gap-2 text-xs font-medium text-destructive md:col-span-full">
                    {report.possibleRepeatAbuse && <span>{t("repeatAbuse")}</span>}
                    {report.possibleReporterOverlap && <span>{t("reporterOverlap")}</span>}
                  </div>
                )}
              </div>
              <ChevronRight aria-hidden className="size-4 shrink-0 text-muted-foreground" />
            </Link>
          </article>
        ))}
      </div>
      <Pagination page={page} pages={pages} total={reports.length}
        onPage={(value) => router.push({ pathname, query: { page: String(value) } })} />
    </section>
  );
}
