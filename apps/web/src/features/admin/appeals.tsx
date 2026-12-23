"use client";

import { useQuery } from "@tanstack/react-query";
import { ArrowUpRight, Scale } from "lucide-react";
import { useSearchParams } from "next/navigation";
import { useTranslations } from "next-intl";
import { Link, useRouter } from "@/i18n/navigation";
import { appeals } from "./queries";
import { visitorUrl } from "./routes";
import { Heading, Pagination, Timestamp } from "./shared";

const size = 15;

export function Appeals() {
  const t = useTranslations("appeals");
  const admin = useTranslations("admin");
  const query = useQuery(appeals);
  const router = useRouter();
  const requested = Number(useSearchParams().get("page"));
  const rows = query.data ?? [];
  const pages = Math.ceil(rows.length / size);
  const page = Number.isInteger(requested) && requested > 0 && requested <= pages ? requested : 1;
  return (
    <>
      <Heading title={admin("appeals")} query={query} />
      <p className="text-sm text-muted-foreground">{t("caption")}</p>
      {query.isSuccess && (rows.length ? (
        <section className="overflow-hidden rounded-xl border bg-card">
          <ul className="divide-y divide-divider">
            {rows.slice((page - 1) * size, page * size).map(row => (
              <li key={row.guestId}>
                <Link prefetch={false} href={visitorUrl(row.guestId)}
                  className="grid gap-3 p-4 hover:bg-accent focus-visible:-outline-offset-2 sm:p-5 md:grid-cols-[1fr_auto]">
                  <div className="min-w-0 space-y-2">
                    <div className="flex flex-wrap items-center gap-2">
                      <Scale aria-hidden className="size-4 text-primary" /><Timestamp value={row.submittedAt} />
                      <span className="font-mono text-xs wrap-anywhere">{row.guestId}</span>
                    </div>
                    {row.note && <p dir="auto" className="whitespace-pre-wrap wrap-anywhere">{row.note}</p>}
                  </div>
                  <div className="grid content-center gap-2 text-sm md:justify-items-end">
                    <span>{row.until ? <>{admin("until")} <Timestamp value={row.until} /></> : admin("indefinite")}</span>
                    <span className="inline-flex items-center gap-1 font-semibold text-primary">{t("view")}<ArrowUpRight className="size-4" /></span>
                  </div>
                </Link>
              </li>
            ))}
          </ul>
          <Pagination page={page} pages={pages} total={rows.length} onPage={n => router.push("/admin/appeals?page=" + n)} />
        </section>
      ) : <p role="status" className="rounded-xl border bg-card p-8 text-center text-muted-foreground">{t("empty")}</p>)}
    </>
  );
}
