import { AdminLoading } from "./loading";
import { ChevronLeft, ChevronRight, RefreshCw } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";

export function Timestamp({ value }: { value: number }) {
  const locale = useLocale();
  const date = new Date(value);
  return <time dateTime={date.toISOString()} className="text-sm text-muted-foreground tabular-nums">
    {date.toLocaleString(locale, { dateStyle: "medium", timeStyle: "medium" })}
  </time>;
}

export function Heading({ title, query, directory, detail }: {
  directory?: boolean; detail?: boolean;
  title: string;
  query: { isPending: boolean; isFetching: boolean; error: Error | null; refetch: () => Promise<unknown> };
}) {
  const t = useTranslations("admin");
  return (
    <>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h1 className="text-2xl font-semibold tracking-tight sm:text-3xl">{title}</h1>
        <Button variant="outline" className="h-11 bg-card" disabled={query.isFetching} onClick={() => void query.refetch()}>
          <RefreshCw aria-hidden className={query.isFetching ? "motion-safe:animate-spin" : ""} />
          {t("refresh")}
        </Button>
      </div>
      {query.isPending && !directory && <AdminLoading detail={detail} />}
      {query.error && <p role="alert" className="text-destructive">{t("failure")}</p>}
    </>
  );
}

export function Pagination({ page, pages, total, onPage }: {
  page: number; pages: number; total: number; onPage: (page: number) => void;
}) {
  const t = useTranslations("admin");
  return (
    <footer className="flex flex-wrap items-center justify-between gap-2 border-t border-divider p-3 text-sm text-muted-foreground">
      <span>{t("results", { count: total })}</span>
      <div className="flex items-center gap-3">
        <Button aria-label={t("previous")} size="icon" variant="outline" className="size-11"
          disabled={page === 1} onClick={() => onPage(page - 1)}><ChevronLeft /></Button>
        <span>{page} / {pages}</span>
        <Button aria-label={t("next")} size="icon" variant="outline" className="size-11"
          disabled={page >= pages} onClick={() => onPage(page + 1)}><ChevronRight /></Button>
      </div>
    </footer>
  );
}
