"use client";

import { VisitorFilters, FilterChips } from "./visitor-filters";
import { LoadingRows, Skeleton } from "@/components/ui/skeleton";
import { adminVisitorQuerySchema, type AdminVisitorQuery } from "@ollu/contracts";
import { useQuery } from "@tanstack/react-query";
import { Ban, ChevronRight, Flag, MessageSquare, Search, Users } from "lucide-react";
import { redirect, useSearchParams } from "next/navigation";
import { useLocale, useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select, SelectTrigger, SelectContent, SelectValue, SelectItem } from "@/components/ui/select";
import { getPathname, Link, useRouter } from "@/i18n/navigation";
import { visitors } from "./directory-queries";
import { directory, visitorUrl } from "./routes";
import { Heading, Pagination, Timestamp } from "./shared";
import { Status } from "./visitor-status";

const columns = "grid items-center gap-2 md:grid-cols-[minmax(0,2.2fr)_1fr_1fr_1fr_1.6fr_20px]";
const defaults = adminVisitorQuerySchema.parse({});

function directoryLink({ page, status, search, ...activity }: AdminVisitorQuery) {
  const query: Record<string, string> = { ...activity };
  if (page > 1) query.page = String(page);
  if (status !== "all") query.status = status;
  if (search) query.search = search;
  return { pathname: directory, query };
}

export function Directory() {
  const params = useSearchParams();
  const router = useRouter();
  const filters = adminVisitorQuerySchema.safeParse(Object.fromEntries(params)).data ?? defaults;

  function filter(next: AdminVisitorQuery) {
    router.push(directoryLink(next));
  }

  const t = useTranslations("admin");
  const locale = useLocale();
  const query = useQuery(visitors(filters));
  const data = query.isSuccess ? query.data : undefined;
  const pages = data ? Math.max(1, Math.ceil(data.total / data.pageSize)) : 1;
  if (data && filters.page > pages) {
    redirect(getPathname({ locale, href: directoryLink({ ...filters, page: pages }) }));
  }
  return (
    <>
      <Heading title={t("visitors")} query={query} directory />
      <dl className="grid grid-cols-2 gap-px overflow-hidden rounded-xl border bg-divider sm:grid-cols-4">
        {([["visitors", Users], ["banned", Ban], ["conversations", MessageSquare], ["reports", Flag]] as const)
          .map(([key, Icon]) => (
            <div key={key} className="space-y-2 bg-card p-3 sm:p-5">
              <dt className="flex items-center gap-2 text-sm font-medium text-muted-foreground">
                <Icon aria-hidden className="size-4 text-primary" />{t(key)}
              </dt>
              <dd className="text-2xl font-semibold tracking-tight tabular-nums sm:text-3xl">{data ? data.stats[key].toLocaleString(locale) : query.isPending ? <Skeleton className="h-8 w-16" /> : "—"}</dd>
            </div>
          ))}
      </dl>
      <section className="overflow-hidden rounded-xl border bg-card">
        <form key={filters.search} className="flex flex-wrap items-center gap-2 p-3 sm:p-4" onSubmit={(event) => {
          event.preventDefault();
          filter({ ...filters, page: 1, search: String(new FormData(event.currentTarget).get("search")).trim() });
        }}>
          <Input type="search" name="search" aria-label={t("search")} placeholder={t("search")} maxLength={36}
            defaultValue={filters.search} pattern="[a-fA-F0-9\-]*" title={t("searchHint")} className="h-11 w-full sm:max-w-sm sm:flex-1" />
          <Button type="submit" className="h-11"><Search aria-hidden />{t("find")}</Button>
          <Select value={filters.status} onValueChange={(status) => {
            if (status === "active" || status === "banned" || status === "all") filter({ ...filters, page: 1, status });
          }}>
            <SelectTrigger aria-label={t("status")} className="min-h-11 flex-1 sm:ml-auto sm:min-w-40 sm:flex-none"><SelectValue /></SelectTrigger>
            <SelectContent position="popper">
              {(["all", "active", "banned"] as const).map((value) => <SelectItem key={value} value={value}>{t(value)}</SelectItem>)}
            </SelectContent>
          </Select>
          <VisitorFilters filters={filters} apply={filter} />
          {(Object.keys(directoryLink(filters).query).length > 0) && <Button type="button" variant="ghost" className="h-11" onClick={() => filter(defaults)}>{t("reset")}</Button>}
        </form>
        <FilterChips filters={filters} apply={filter} />
        <div className={columns + " hidden border-y border-divider bg-muted px-5 py-3 text-xs font-medium text-muted-foreground md:grid"}>
          <span>{t("id")}</span><span>{t("status")}</span><span>{t("conversations")}</span><span>{t("received")}</span><span>{t("joined")}</span>
        </div>
        {query.isPending && <LoadingRows label={t("pending")} count={6} />}
        {data && (
          <>
            {!data.visitors.length && <p role="status" className="p-8 text-center text-muted-foreground">{t("none")}</p>}
            <ul className="divide-y divide-divider">
              {data.visitors.map((guest) => (
                <li key={guest.id}>
                  <Link prefetch={false} href={visitorUrl(guest.id)}
                    className={columns + " w-full cursor-pointer grid-cols-[1fr_auto] px-4 py-4 text-left text-sm hover:bg-accent focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring sm:px-5"}>
                    <span className="col-span-full font-mono text-xs font-medium wrap-anywhere md:col-auto">{guest.id}</span>
                    <Status guest={guest} />
                    <span className="max-md:row-start-3"><span className="md:sr-only">{t("conversations")} </span>{guest.conversations}</span>
                    <span className="max-md:col-start-1"><span className="md:sr-only">{t("received")} </span>{guest.reportsReceived}</span>
                    <span className="max-md:col-span-full"><Timestamp value={guest.createdAt} /></span>
                    <ChevronRight className="size-4 text-muted-foreground max-md:col-start-2 max-md:row-start-2" aria-hidden />
                  </Link>
                </li>
              ))}
            </ul>
            <Pagination page={filters.page} pages={pages} total={data.total} onPage={(page) => filter({ ...filters, page })} />
          </>
        )}
      </section>
    </>
  );
}
