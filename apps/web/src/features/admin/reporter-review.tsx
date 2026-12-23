"use client";

import { reviewResultSchema, type QueuedReport, type ReportReview } from "@ollu/contracts";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useTranslations } from "next-intl";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { Skeleton } from "@/components/ui/skeleton";
import { Link } from "@/i18n/navigation";
import { ApiError } from "@/lib/api";
import { adminRequest, clearAdminQueue } from "./queries";
import { visitorUrl } from "./routes";

export function ReporterReview({ report }: { report: QueuedReport }) {
  const t = useTranslations("escalation");
  const cache = useQueryClient();
  const [choice, choose] = useState<ReportReview["decision"]>();
  const save = useMutation({
    retry: false,
    gcTime: 0,
    mutationFn: (body: ReportReview) => adminRequest(`/admin/reports/${report.id}/eligibility`, reviewResultSchema, {
      method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body),
    }),
    onSuccess: () => cache.invalidateQueries({ queryKey: ["admin"] }),
    onError: error => {
      if (error instanceof ApiError && [401, 403].includes(error.status)) {
        clearAdminQueue(cache);
        window.location.reload();
      }
    },
  });
  const stale = save.error instanceof ApiError && save.error.status === 409;
  if (!report.eligibility) return null;
  return (
    <section className="space-y-3 border-t border-divider pt-4">
      <h2 className="font-semibold">{t("title")}</h2>
      {report.eligibility === "review" && !save.isSuccess ? (
        <form className="grid gap-3" onSubmit={event => {
          event.preventDefault();
          if (choice && !save.isPending) save.mutate({ decision: choice });
        }}>
          <p className="text-sm text-muted-foreground">{t("hint")}</p>
          <RadioGroup aria-label={t("title")} value={choice ?? ""} disabled={save.isPending || stale}
            onValueChange={value => { if (value === "confirmed" || value === "excluded") choose(value); }}>
            <RadioGroupItem value="confirmed">{t("count")}</RadioGroupItem>
            <RadioGroupItem value="excluded">{t("skip")}</RadioGroupItem>
          </RadioGroup>
          {choice === "confirmed" && <p role="status" className="text-sm font-medium">{t("warning")}</p>}
          {save.isError && <p role="alert" className="text-sm text-destructive">{t(stale ? "stale" : "error")}</p>}
          <Button className="h-11 sm:justify-self-start" disabled={!choice || save.isPending || stale}>
            {save.isPending ? <Skeleton className="h-4 w-24 bg-current/20" label={t("save")} /> : t("save")}
          </Button>
        </form>
      ) : <p role="status" className="text-sm">{t(save.data?.banned ? "banned" : report.eligibility)}</p>}
      <Link prefetch={false} className="inline-flex items-center text-sm font-medium text-primary underline-offset-4 hover:underline"
        href={visitorUrl(report.reportedId) + "/bans"}>{t("history")}</Link>
    </section>
  );
}
