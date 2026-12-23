"use client";

import { Skeleton } from "@/components/ui/skeleton";
import { adminBansSchema, type AdminBans, type BanDecision } from "@ollu/contracts";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowLeft, Ban, CalendarClock, CheckCircle, InfinityIcon, Undo2 } from "lucide-react";
import { useTranslations } from "next-intl";
import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { Textarea } from "@/components/ui/textarea";
import { Link } from "@/i18n/navigation";
import { ApiError } from "@/lib/api";
import { bans, visitor } from "./directory-queries";
import { adminRequest, clearAdminQueue } from "./queries";
import { Heading, Timestamp } from "./shared";

function Decision({ state }: { state: AdminBans }) {
  const { id, banned, bannedUntil } = state;
  const t = useTranslations("adminBans");
  const cache = useQueryClient();
  const [choice, setChoice] = useState(banned ? "lift" : "fixed");
  const [reason, setReason] = useState("");
  const [invalid, setInvalid] = useState(false);
  const action = !banned ? "ban" : choice === "reverse" ? "reverse" : "lift";
  const Icon = { ban: Ban, lift: CheckCircle, reverse: Undo2 }[action];
  const mutation = useMutation({
    retry: false,
    gcTime: 0,
    mutationFn: (decision: BanDecision) => adminRequest(`/admin/visitors/${id}/bans`, adminBansSchema, {
      method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(decision),
    }),
    onSuccess: async () => {
      await Promise.all([bans(id).queryKey, visitor(id).queryKey, ["admin", "visitors"]]
        .map(queryKey => cache.invalidateQueries({ queryKey })));
    },
    onError: error => {
      if (error instanceof ApiError && [401, 403].includes(error.status)) {
        clearAdminQueue(cache);
        window.location.reload();
      }
    },
  });
  const status = mutation.error instanceof ApiError ? mutation.error.status : null;
  const options = banned ? [["lift", CheckCircle], ["reverse", Undo2]] as const
    : [["fixed", CalendarClock], ["forever", InfinityIcon]] as const;
  return (
    <form className="grid min-w-0 gap-4 rounded-xl border bg-card p-4 sm:p-6" onSubmit={event => {
      event.preventDefault();
      const until = banned ? bannedUntil : choice === "forever" ? null
        : new Date(String(new FormData(event.currentTarget).get("until"))).getTime();
      if (!banned && until !== null && !(until > Date.now())) return setInvalid(true);
      mutation.mutate({ action, reason, until, previous: state.banEvents[0]?.id ?? null });
    }}>
      <h2 className="text-lg font-semibold">{t(banned ? "remove" : "issue")}</h2>
      <RadioGroup aria-label={t(banned ? "remove" : "issue")} value={choice} onValueChange={value => {
        setChoice(value);
        setInvalid(false);
      }} className="gap-2 sm:grid-cols-2">
        {options.map(([value, Option]) => (
          <RadioGroupItem key={value} value={value} className="text-left">
            <Option aria-hidden className="size-4 shrink-0" />{t(value)}
          </RadioGroupItem>
        ))}
      </RadioGroup>
      <p className="text-sm text-muted-foreground">{t(!banned ? "scope" : choice === "lift" ? "keep" : "correct")}</p>
      {choice === "fixed" && (
        <label className="grid min-w-0 gap-2 text-sm font-medium">
          {t("deadline", { zone: Intl.DateTimeFormat().resolvedOptions().timeZone })}
          <Input type="datetime-local" name="until" required max="9999-12-31T23:59" className="h-11 min-w-0"
            onChange={() => setInvalid(false)} aria-invalid={invalid} />
        </label>
      )}
      <label className="grid min-w-0 gap-2 text-sm font-medium">
        {t("reason")}
        <Textarea required maxLength={500} value={reason} onChange={event => setReason(event.target.value)} />
      </label>
      {(invalid || mutation.error) && <p role="alert" className="text-sm text-destructive">
        {t(invalid || status === 400 ? "invalid" : status === 409 ? "stale" : "failure")}
      </p>}
      <Button type="submit" className="h-11 sm:justify-self-start" variant={banned ? "default" : "destructive"}
        disabled={!reason.trim() || mutation.isPending || status === 409}>
        <Icon aria-hidden />{mutation.isPending ? <Skeleton label={t("saving")} className="h-4 w-20 bg-current/20" /> : t(action)}
      </Button>
    </form>
  );
}

export function BansPage({ id }: { id: string }) {
  const t = useTranslations("adminBans");
  const admin = useTranslations("admin");
  const escalation = useTranslations("escalation");
  const query = useQuery(bans(id));
  const data = query.isSuccess ? query.data : undefined;
  const expiry = data?.banned ? data.bannedUntil : null;
  const [expired, setExpired] = useState<number>();
  const state = data && expiry && expired === expiry ? { ...data, banned: false } : data;
  useEffect(() => {
    if (!expiry) return;
    // Keep the page accurate without renewing an idle Administrator session.
    let timer: number;
    const expire = () => {
      const remaining = expiry - Date.now();
      if (remaining > 0) {
        timer = window.setTimeout(expire, Math.min(remaining, 2_147_483_647));
        return;
      }
      setExpired(expiry);
    };
    timer = window.setTimeout(expire, 0);
    return () => window.clearTimeout(timer);
  }, [expiry]);
  return (
    <>
      <Button asChild variant="ghost" className="-ml-3 h-11">
        <Link prefetch={false} href={`/admin/visitors/${id}`}><ArrowLeft aria-hidden />{admin("visitor")}</Link>
      </Button>
      <Heading detail title={t("title")} query={query} />
      {state && <>
        <div className="flex flex-wrap items-center gap-3 rounded-xl border bg-card p-4 sm:px-6">
          <span className="font-mono text-sm wrap-anywhere">{id}</span>
          <strong className={state.banned ? "text-destructive" : "text-primary"}>
            {admin(state.banned ? "restricted" : "clear")}
          </strong>
          {state.banned && (expiry ? <span>{admin("until")} <Timestamp value={expiry} /></span> : t("forever"))}
        </div>
        <div className="grid items-start gap-5 lg:grid-cols-2">
          <Decision key={String(state.banned) + state.banEvents[0]?.id} state={state} />
          <section className="min-w-0 rounded-xl border bg-card">
            <h2 className="p-4 text-lg font-semibold sm:px-6">{t("history")}</h2>
            {!state.banEvents.length && <p className="border-t border-divider p-4 text-sm text-muted-foreground sm:px-6">{t("empty")}</p>}
            <ol>
              {state.banEvents.map(entry => (
                <li key={entry.id} className="grid gap-2 border-t border-divider p-4 text-sm wrap-anywhere sm:px-6">
                  <div className="flex flex-wrap justify-between gap-1">
                    <strong>{t(entry.action === "ban" ? "issued" : entry.action === "lift" ? "lifted" : "reversed")}</strong>
                    <Timestamp value={entry.createdAt} />
                  </div>
                  {entry.action === "ban" && <span>{entry.until ? <>{admin("until")} <Timestamp value={entry.until} /></> : t("forever")}</span>}
                  {entry.automaticLevel ? (
                    <>
                      <strong className="text-primary">{escalation("level", { level: entry.automaticLevel })}</strong>
                      <p>{escalation("basis")}</p>
                      <div className="flex flex-wrap gap-2">
                        {entry.reportIds?.map((report, index) => (
                          <Button key={report} variant="outline" size="sm" asChild>
                            <Link prefetch={false} href={`/admin/reports/${report}`}>{admin("report")} {index + 1}</Link>
                          </Button>
                        ))}
                      </div>
                    </>
                  ) : (
                    <>
                      <p className="whitespace-pre-wrap">{entry.reason}</p>
                      <p className="text-xs text-muted-foreground">{t("author")} <span className="font-mono">{entry.accountId}</span></p>
                    </>
                  )}
                </li>
              ))}
            </ol>
          </section>
        </div>
      </>}
    </>
  );
}
